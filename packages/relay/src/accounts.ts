import { betterAuth } from "better-auth";
import { bearer } from "better-auth/plugins";

import type { Database } from "./database";
import { endsBrowsers, LOGIN_CODE_OF, loginCodes, VIA } from "./login-codes";
import { passwordTries } from "./password-tries";
import { Refusal } from "./refusal";
import { rootPassword } from "./root-password";
import { Roots } from "./roots";

/** Who is signed in, and with which session. */
export type Session = { account: string; id: string; made: number; byPassword: boolean };

/** Sessions by their ids: those of the devices that go, and of all that stay. */
export type Ending = { gone: string[]; kept: string[] };

/** Where the accounts of a gateway are: at itself, or at another one. */
export interface Accounts {
  /** Answers what is under `/api/auth/` and `/api/keys/`. `ip`: who asks, for the limits. */
  answer(request: Request, path: string, ip: string): Promise<Response>;
  /** Null: signed out. */
  session(request: Request, ip: string): Promise<Pick<Session, "account" | "id"> | null>;
  /** The ids of all sessions that whoever asks has, on any device. Null: nobody knows them all. */
  sessions(request: Request, ip: string): Promise<string[] | null>;
  /** Ends those of devices that are removed, and what else it can tell nobody should have. Refuses if it cannot find one. */
  end(request: Request, account: string, sessions: Ending, ip: string): Promise<void>;
  /** The public half of the account's root key. Null while it has none. */
  root(request: Request, account: string, ip: string): Promise<string | null>;
  /** It was deleted. False also when nobody knows. */
  isGone(account: string): Promise<boolean>;
}

/** What a client may ask there. What is not here cannot be reached, whatever else is behind it. */
const ASKED = new Set([
  ...[
    ...["sign-up/email", "sign-in/email", "sign-out", "email-verified"],
    ...["request-password-reset", "reset-password", "root-password", "change-password", "delete-user"],
    ...["login-code", "login-code/guest", "login-code/peek", "login-code/redeem"],
  ].map((path) => `/api/auth/${path}`),
  ...["anchor", "bootstrap", "reset", "wrapped-root/pending", "wrapped-root/commit", "recovery-root"].map(
    (path) => `/api/keys/${path}`,
  ),
]);
export const isAsked = (path: string): boolean => ASKED.has(path);

const DAY_S = 86_400;
const IP = "x-veynode-ip";

export type OwnAccountsOptions = {
  /** For better-auth, which takes D1 and Bun's SQLite as they are. */
  database: unknown;
  db: Database;
  /** Signs the sessions: 32 random letters or more. */
  secret: string;
  /** Where the gateway is. */
  origin: string;
  /** Whether anybody can make an account, or only the first one who comes. */
  signUp: "open" | "first";
  /** A gateway of one's own sends no mail: whoever runs it gets the link to a new password. */
  onReset: (email: string, link: string) => void;
  onDeleted: (account: string) => Promise<void>;
};

/** Accounts of the gateway's own, on better-auth. The password it gets is the half that a device makes for it, never the real one. */
export class OwnAccounts implements Accounts {
  readonly #roots: Roots;
  readonly #auth;

  constructor(private readonly options: OwnAccountsOptions) {
    const { database, db, secret, origin, onReset, onDeleted } = options;
    this.#roots = new Roots(db);
    const signedByRoot = rootPassword(
      async (account, asked) => await this.#roots.keepFor(account, asked),
      async (account) => await this.#endCodes(account),
    );
    this.#auth = betterAuth({
      appName: "Veynode",
      database: database as D1Like,
      secret,
      baseURL: origin,
      basePath: "/api/auth",
      telemetry: { enabled: false },
      emailAndPassword: {
        enabled: true,
        revokeSessionsOnPasswordReset: true,
        onPasswordReset: async ({ user }) => await this.#endCodes(user.id),
        sendResetPassword: async ({ user, token }) => onReset(user.email, `${origin}/reset?token=${token}`),
      },
      // `freshAge`: else it would not say which sessions there are to who signed in more than a day ago.
      session: { expiresIn: 30 * DAY_S, updateAge: DAY_S, freshAge: 0, additionalFields: VIA },
      user: { deleteUser: { enabled: true, afterDelete: async ({ id }) => await onDeleted(id) } },
      plugins: [bearer(), loginCodes(), endsBrowsers(), passwordTries(), signedByRoot],
      rateLimit: {
        enabled: true,
        storage: "database",
        customRules: { "/get-session": false, "/list-sessions": false },
      },
      // `defaultFindManyLimit`: how many sessions of an account it finds. Its own 100 leave out the newest.
      advanced: { ipAddress: { ipAddressHeaders: [IP] }, database: { defaultFindManyLimit: 1000 } },
    });
  }

  async answer(request: Request, path: string, ip: string): Promise<Response> {
    if (path.startsWith("/api/keys/")) {
      const session = await this.session(request, ip);
      if (!session) throw new Refusal(401, "You are signed out");
      return Response.json(await this.#roots.answer(request, path.slice("/api/keys/".length), session));
    }
    if (path === "/api/auth/sign-up/email" && this.options.signUp === "first") {
      const [somebody] = await this.options.db.all('SELECT 1 FROM "user" LIMIT 1');
      if (somebody) throw new Refusal(403, "This gateway takes no new accounts", "SIGN_UP_CLOSED");
    }
    if (path === "/api/auth/delete-user" || path === "/api/auth/reset-password") await this.#look(request, path);
    const answer = await this.#ask(request, path, ip);
    if (path === "/api/auth/request-password-reset" && answer.ok)
      // Said of every address, so nobody learns which ones have an account.
      throw new Refusal(503, "This gateway sends no mail. Whoever runs it finds the link in its log", "NO_MAIL");
    return answer;
  }

  async session(request: Request, ip: string): Promise<Session | null> {
    const answer = await this.#ask(request, "/api/auth/get-session", ip, "GET");
    if (!answer.ok) throw new Error(`better-auth: ${answer.status}`);
    const found = (await answer.json()) as {
      session: { id: string; createdAt: string; via?: string | null };
      user: { id: string };
    } | null;
    if (!found) return null;
    const { id, createdAt, via } = found.session;
    return { account: found.user.id, id, made: Date.parse(createdAt), byPassword: !via };
  }

  async sessions(request: Request, ip: string): Promise<string[]> {
    const answer = await this.#ask(request, "/api/auth/list-sessions", ip, "GET");
    if (!answer.ok) throw new Error(`better-auth: ${answer.status}`);
    return ((await answer.json()) as { id: string }[]).map(({ id }) => id);
  }

  /**
   * All but `kept`: whoever took a computer may have made it a second session, or a code for one, that no device is
   * listed with. One that signs in at this very moment has to do so again.
   */
  async end(_: Request, account: string, { kept }: Ending): Promise<void> {
    const { db } = this.options;
    await this.#endCodes(account);
    await db.run(
      'DELETE FROM session WHERE "userId" = ? AND id NOT IN (SELECT value FROM json_each(?))',
      ...[account, JSON.stringify(kept)],
    );
  }

  /** Whoever was in the account may have made one, to come back with. */
  async #endCodes(account: string): Promise<void> {
    await this.options.db.run(`DELETE FROM verification WHERE ${LOGIN_CODE_OF} = ?`, account);
  }

  async root(_: Request, account: string): Promise<string | null> {
    return await this.#roots.publicKey(account);
  }

  async isGone(account: string): Promise<boolean> {
    return (await this.options.db.all('SELECT 1 FROM "user" WHERE id = ?', account)).length === 0;
  }

  /** What better-auth does not mind. */
  async #look(request: Request, path: string): Promise<void> {
    const body = (await request
      .clone()
      .json()
      .catch(() => null)) as Record<string, unknown> | null;
    if (path === "/api/auth/delete-user") {
      // Without one a session would do, and whoever took a device has that.
      if (typeof body?.password !== "string" || !body.password)
        throw new Refusal(400, "The password is required", "PASSWORD_REQUIRED");
      return;
    }
    // The address is part of the password's keys: with another one the new password would open nothing.
    const [link] = await this.options.db.all<{ email: string }>(
      'SELECT email FROM verification JOIN "user" ON "user".id = value WHERE identifier = ?',
      `reset-password:${String(body?.token)}`,
    );
    if (link && link.email !== String(body?.email).trim().toLowerCase())
      throw new Refusal(400, "This link is of another email", "RESET_EMAIL_MISMATCH");
  }

  async #ask(request: Request, path: string, ip: string, method = request.method): Promise<Response> {
    const { origin } = this.options;
    const authorization = request.headers.get("authorization");
    return await this.#auth.handler(
      new Request(origin + path, {
        method,
        headers: {
          origin,
          [IP]: ip,
          "content-type": "application/json",
          ...(authorization !== null && { authorization }),
        },
        ...(method === "POST" && { body: await request.text() }),
      }),
    );
  }
}
/** better-auth tells by itself which one it got. */
type D1Like = NonNullable<Parameters<typeof betterAuth>[0]["database"]>;
