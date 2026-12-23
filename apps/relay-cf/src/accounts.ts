import { verify } from "@veynode/crypto";
import { type Account, type accountRequests, deviceWords } from "@veynode/protocol";
import { betterAuth } from "better-auth";
import { bearer, emailOTP } from "better-auth/plugins";
import type { z } from "zod";

import { Refusal } from "./refusal";

type Body<Path extends keyof typeof accountRequests> = z.infer<(typeof accountRequests)[Path]>;
type Options = {
  db: D1Database;
  secret: string;
  /** Where the service is, as the devices know it. */
  origin: string;
  mail: (to: string, code: string) => Promise<void>;
  now?: () => number;
};
/** Who asks: with which session, and from which address on the net. */
export type Caller = { token: string | undefined; ip: string };

const DAY_S = 86_400;
const HOUR_MS = 3_600_000;
const CODE_MINUTES = 10;
/** Codes mailed to one address in an hour, and to all in a day: nobody floods a person, or spends what we may send. */
const MAILS_TO_ONE = 10;
const MAILS_TO_ALL = 1000;

const NOT_SENT = "The code could not be sent. Try again later";
const SIGNED_OUT = "You are signed out";

/**
 * The accounts, on better-auth: its codes, sessions and limits by address on the net. Only what is here can be reached
 * of it. A session is a device's, which holds its token.
 */
export class Accounts {
  readonly #options: Options;
  readonly #now: () => number;

  constructor(options: Options) {
    this.#options = options;
    this.#now = options.now ?? Date.now;
  }

  async sendCode({ email }: Body<"/api/code">, caller: Caller): Promise<void> {
    let sent: Promise<void> | undefined;
    const mail = (to: string, code: string) => (sent = this.#mail(to, code));
    const answer = await this.#ask("/email-otp/send-verification-otp", caller, { email, type: "sign-in" }, mail);
    // better-auth answers as if all went well when a mail did not go out.
    await sent;
    await refuse(answer, NOT_SENT);
    if (!sent) throw new Refusal(503, NOT_SENT);
  }

  async signIn({ email, code, device, proof }: Body<"/api/sign-in">, caller: Caller): Promise<{ token: string }> {
    const words = new TextEncoder().encode(deviceWords(this.#options.origin, email, code));
    if (!(await verify(device.id, proof, words)))
      throw new Refusal(400, "This device could not show that it is itself");
    const token = await this.#redeem(email, code, caller);
    const session = await this.#session({ ...caller, token });
    // Signed in again, perhaps to another account: what it had before ends.
    const { db } = this.#options;
    await db.batch([
      db.prepare('DELETE FROM "session" WHERE id = (SELECT session_id FROM device WHERE id = ?)').bind(device.id),
      db
        .prepare("INSERT INTO device (id, session_id, name, seen_at) VALUES (?, ?, ?, ?)")
        .bind(device.id, session.id, device.name, this.#now()),
    ]);
    return { token };
  }

  async read(caller: Caller): Promise<Account> {
    const { id, userId, email } = await this.#session(caller);
    const { db } = this.#options;
    await db.prepare("UPDATE device SET seen_at = ? WHERE session_id = ?").bind(this.#now(), id).run();
    const { results } = await db
      .prepare(
        `SELECT device.id, device.name, seen_at AS seen FROM device JOIN "session" ON "session".id = session_id
         WHERE "userId" = ? AND "expiresAt" > ? ORDER BY seen_at DESC`,
      )
      .bind(userId, new Date(this.#now()).toISOString())
      .all<Account["devices"][number]>();
    return { email, devices: results };
  }

  async signOut(caller: Caller): Promise<void> {
    const { id } = await this.#session(caller);
    await this.#options.db.prepare('DELETE FROM "session" WHERE id = ?').bind(id).run();
  }

  async removeDevice({ id }: Body<"/api/device/remove">, caller: Caller): Promise<void> {
    const { userId } = await this.#session(caller);
    await this.#options.db
      .prepare('DELETE FROM "session" WHERE "userId" = ? AND id = (SELECT session_id FROM device WHERE id = ?)')
      .bind(userId, id)
      .run();
  }

  /** Not with a session alone: whoever took a device could do it. */
  async delete({ code }: Body<"/api/account/delete">, caller: Caller): Promise<void> {
    const { userId, email } = await this.#session(caller);
    await this.#redeem(email, code, caller);
    // Its sessions and devices go with it.
    await this.#options.db.prepare('DELETE FROM "user" WHERE id = ?').bind(userId).run();
    await this.#options.db
      .prepare("DELETE FROM mail_count WHERE key = ?")
      .bind(await hashOf(email))
      .run();
  }

  /** Changes the code for a new session. */
  async #redeem(email: string, code: string, { ip }: Caller): Promise<string> {
    const answer = await this.#ask("/sign-in/email-otp", { ip, token: undefined }, { email, otp: code });
    await refuse(answer, "This code is not right, or too old");
    return ((await answer.json()) as { token: string }).token;
  }

  async #session(caller: Caller): Promise<{ id: string; userId: string; email: string }> {
    if (!caller.token) throw new Refusal(401, SIGNED_OUT);
    const answer = await this.#ask("/get-session", caller);
    await refuse(answer, "Your account cannot be read. Try again later");
    const found = (await answer.json()) as { session: { id: string }; user: { id: string; email: string } } | null;
    if (!found) throw new Refusal(401, SIGNED_OUT);
    return { id: found.session.id, userId: found.user.id, email: found.user.email };
  }

  async #mail(to: string, code: string): Promise<void> {
    if ((await this.#count(await hashOf(to), HOUR_MS)) > MAILS_TO_ONE)
      throw new Refusal(429, "Too many codes were sent to this address. Try again in an hour");
    if ((await this.#count("all", 24 * HOUR_MS)) > MAILS_TO_ALL) {
      console.error("No more codes are mailed today");
      throw new Refusal(503, NOT_SENT);
    }
    await this.#options.mail(to, code).catch((error: unknown) => {
      console.error("A code was not mailed:", error instanceof Error ? error.name : "unknown");
      throw new Refusal(503, NOT_SENT);
    });
  }

  /** Counts one more, and says how many there were in this window. */
  async #count(key: string, window: number): Promise<number> {
    const now = this.#now();
    const row = await this.#options.db
      .prepare(
        `INSERT INTO mail_count (key, since, count) VALUES (?1, ?2, 1) ON CONFLICT (key) DO UPDATE SET
           count = CASE WHEN since <= ?3 THEN 1 ELSE count + 1 END,
           since = CASE WHEN since <= ?3 THEN ?2 ELSE since END
         RETURNING count`,
      )
      .bind(key, now, now - window)
      .first<{ count: number }>();
    return row?.count ?? 1;
  }

  async #ask(path: string, { token, ip }: Caller, body?: object, mail?: Options["mail"]): Promise<Response> {
    const { db, secret, origin } = this.#options;
    const auth = betterAuth({
      appName: "Veynode",
      database: db,
      secret,
      baseURL: origin,
      basePath: "/auth",
      telemetry: { enabled: false },
      session: { expiresIn: 90 * DAY_S, updateAge: DAY_S },
      plugins: [
        bearer(),
        emailOTP({
          expiresIn: CODE_MINUTES * 60,
          storeOTP: "hashed",
          // Whether it went out is told by sendCode, which waits for it too.
          sendVerificationOTP: async ({ email, otp }) => await mail?.(email, otp).catch(() => {}),
          rateLimit: { window: 60, max: 5 },
        }),
      ],
      // Reading the account is no secret to guess, and each is behind a token.
      rateLimit: { enabled: true, storage: "database", customRules: { "/get-session": false } },
      advanced: { ipAddress: { ipAddressHeaders: ["x-caller"] } },
    });
    return await auth.handler(
      new Request(`${origin}/auth${path}`, {
        method: body ? "POST" : "GET",
        headers: {
          origin,
          "x-caller": ip,
          ...(body && { "content-type": "application/json" }),
          ...(token !== undefined && { authorization: `Bearer ${token}` }),
        },
        ...(body && { body: JSON.stringify(body) }),
      }),
    );
  }
}

/** An address as `mail_count` has it. */
async function hashOf(address: string): Promise<string> {
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(address));
  return [...new Uint8Array(hash)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function refuse(answer: Response, why: string): Promise<void> {
  if (answer.ok) return;
  if (answer.status === 429) throw new Refusal(429, "Too many tries. Wait a minute");
  if (answer.status >= 500) {
    console.error("better-auth:", answer.status, await answer.text());
    throw new Refusal(503, "The account service has a problem. Try again later");
  }
  throw new Refusal(400, why);
}
