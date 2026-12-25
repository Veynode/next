import { isCertified, isSigned, verify } from "@veynode/crypto";
import {
  type Certificate,
  controlledWords,
  type deviceRequests,
  type Directory,
  type HandedLogin,
  type OpenedPasskey,
  type RelayAsk,
  relayWords,
  type Removals,
} from "@veynode/protocol";
import type { z } from "zod";

import type { Ending } from "./accounts";
import type { Database } from "./database";
import { Refusal } from "./refusal";

type Body<Path extends keyof typeof deviceRequests> = z.infer<(typeof deviceRequests)[Path]>;
/** Who asks: which account, by which session, and the public half of the account's root key now. */
export type Member = { account: string; session: string; root: string };

const DAY_MS = 86_400_000;
/** A session that nobody uses ends by then. */
const LIVES_MS = 31 * DAY_MS;
/** A device says each day that it is signed in still. Without that it is not connected any more. */
const SAID_MS = 25 * 3_600_000;
/** What a device signed for the relay is good for so long: its clock may be wrong, and alone it opens no computer. */
const PROOF_MS = DAY_MS;
/** As long as a login code is good. */
const HANDED_MS = 10 * 60_000;
const NOT_IN = "This computer does not belong to the account any more. Sign in again";
const MOST_DEVICES = 200;
const MOST_PASSKEYS = 20;
/** Before the session of a computer that is only controlled: that is none of the account. */
const OWN = "own:";
const isOwn = (session: string) => session.startsWith(OWN);
/** Of the phones at one address that wait to be let in: anybody can ask. */
const MOST_ASKING = 20;

/**
 * Which devices an account has. The gateway only keeps the list: each device has a certificate of the account's root key,
 * which was never here, and the devices look at those themselves.
 */
export class Devices {
  constructor(
    private readonly db: Database,
    private readonly now: () => number = Date.now,
  ) {}

  /** `sessions`: asks for those that the account has now. True when the others have to hear of it. */
  async register(
    { account, session, root }: Member,
    { certificate, name }: Body<"/api/devices">,
    sessions: () => Promise<string[] | null>,
  ): Promise<boolean> {
    // Another root key: the person started over, and nothing of before counts.
    const wiped = await this.db.run("DELETE FROM directory WHERE account = ? AND root <> ?", account, root);
    await this.db.run("INSERT INTO directory (account, root) VALUES (?, ?) ON CONFLICT DO NOTHING", account, root);
    const { id, controlled } = certificate.claims;
    const isRemoved = (await this.#removals(account))?.claims.ids.includes(id);
    if (controlled || isRemoved || !(await isCertified({ account, root }, certificate, this.now())))
      throw new Refusal(403, "This device does not belong to the account any more. Sign in again");
    // A device goes with its session, as when the password was changed. Not one that came since they were asked for.
    const asked = this.now();
    const live = await sessions();
    const out =
      live !== null &&
      (await this.db.run(
        `DELETE FROM member WHERE account = ? AND seen < ? AND session NOT LIKE '${OWN}%'
         AND session NOT IN (SELECT value FROM json_each(?))`,
        ...[account, asked, JSON.stringify(live)],
      )) > 0;
    const isNews = await this.#write({ account, session }, { certificate, name });
    return out || wiped > 0 || isNews;
  }

  /** The same for a computer that is only controlled: its key and its certificate say who it is. */
  async registerControlled({ certificate, name, ...signed }: Body<"/api/controlled">) {
    const { account, id, kind, controlled } = certificate.claims;
    const root = await this.#rootOf(account);
    if (
      !(root && controlled && kind === "computer") ||
      !(await this.#isSignedBy("/api/controlled", { account, id, ...signed })) ||
      (await this.#removals(account))?.claims.ids.includes(id) ||
      !(await isCertified({ account, root }, certificate, this.now()))
    )
      throw new Refusal(401, NOT_IN);
    const isNews = await this.#write({ account, session: OWN + signed.session }, { certificate, name });
    return { account, isNews };
  }

  async leaveControlled({ account, id, ...signed }: Body<"/api/controlled/leave">): Promise<void> {
    if (!(await this.#isSignedBy("/api/controlled/leave", { account, id, ...signed }))) throw new Refusal(401, NOT_IN);
    await this.leave({ account, session: OWN + signed.session }, { id });
  }

  async #isSignedBy(
    path: Parameters<typeof controlledWords>[0],
    asked: { account: string; id: string; session: string; at: number; proof: string },
  ): Promise<boolean> {
    if (!(Math.abs(this.now() - asked.at) < PROOF_MS)) return false;
    return await verify(asked.id, asked.proof, new TextEncoder().encode(controlledWords(path, asked)));
  }

  async #rootOf(account: string): Promise<string | undefined> {
    const [found] = await this.db.all<{ root: string }>("SELECT root FROM directory WHERE account = ?", account);
    return found?.root;
  }

  /** True when the others have to hear of it. */
  async #write(
    { account, session }: Pick<Member, "account" | "session">,
    { certificate, name }: Body<"/api/devices">,
  ): Promise<boolean> {
    const { id } = certificate.claims;
    const [known] = await this.db.all<{ name: string; certificate: string }>(
      "SELECT name, certificate FROM member WHERE account = ? AND id = ?",
      ...[account, id],
    );
    const [all] = await this.db.all<{ count: number }>(
      "SELECT count(*) AS count FROM member WHERE account = ?",
      account,
    );
    if (!known && all!.count >= MOST_DEVICES) throw new Refusal(429, "The account has too many devices");
    const saved = JSON.stringify(certificate);
    // A device has one session as long as it is there. Another one would hide behind its name, and stay when its own goes.
    const written = await this.db.run(
      `INSERT INTO member (account, id, certificate, name, session, seen) VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT DO UPDATE SET certificate = excluded.certificate, name = excluded.name,
       seen = excluded.seen WHERE session = excluded.session`,
      ...[account, id, saved, name, session, this.now()],
    );
    if (written === 0) throw new Refusal(403, "This device is signed in already");
    return known?.name !== name || known.certificate !== saved;
  }

  /** `end`: ends the sessions of those. */
  async remove(
    { account, session, root }: Member,
    removals: Removals,
    end: (sessions: Ending) => Promise<void>,
  ): Promise<void> {
    if (!(await isSigned({ account, root }, removals))) throw new Refusal(403, "This device may not remove others");
    const { serial, ids } = removals.claims;
    // One that is only controlled has no session to end, and goes by its id.
    const members = (
      await this.db.all<{ certificate: string; session: string }>(
        "SELECT certificate, session FROM member WHERE account = ?",
        account,
      )
    ).filter((one) => !isOwn(one.session));
    const isIn = (one: { certificate: string }) => this.#isIn(JSON.parse(one.certificate) as Certificate, removals);
    const gone = members.flatMap((one) => (isIn(one) || one.session === session ? [] : [one.session]));
    const kept = members.flatMap((one) => (isIn(one) && !gone.includes(one.session) ? [one.session] : []));
    // First of all, as a computer has the root key itself: signed in, it could come back as another device.
    await end({ gone, kept: [session, ...kept] });
    const changed = await this.db.run(
      "UPDATE directory SET removals = ?, serial = ? WHERE account = ? AND root = ? AND serial < ?",
      ...[JSON.stringify(removals), serial, account, root, serial],
    );
    // Two removed one at the same time, and each knows only of its own.
    if (changed === 0) throw new Refusal(409, "The devices changed meanwhile. Try again");
    await this.db.run(
      `DELETE FROM member WHERE account = ?
       AND (id IN (SELECT value FROM json_each(?)) OR session IN (SELECT value FROM json_each(?)))`,
      ...[account, JSON.stringify(ids), JSON.stringify(gone)],
    );
  }

  async leave(
    { account, session }: Pick<Member, "account" | "session">,
    { id }: Body<"/api/devices/leave">,
  ): Promise<void> {
    await this.db.run("DELETE FROM member WHERE account = ? AND id = ? AND session = ?", account, id, session);
  }

  async list(account: string, online: string[]): Promise<Directory> {
    const removals = await this.#removals(account);
    const members = await this.db.all<{ certificate: string; name: string; seen: number }>(
      "SELECT certificate, name, seen FROM member WHERE account = ? ORDER BY seen DESC",
      account,
    );
    const passkeys = await this.db.all<Directory["passkeys"][number]>(
      "SELECT credential, name, made FROM passkey WHERE account = ? ORDER BY made",
      account,
    );
    const devices = members.map((member) => {
      const certificate = JSON.parse(member.certificate) as Certificate;
      // `session`: versions up to 0.2.0-beta.17 take no list without it.
      return { ...member, certificate, online: online.includes(certificate.claims.id), session: "" };
    });
    const isIn = ({ certificate }: (typeof devices)[number]) => this.#isIn(certificate, removals);
    const now = devices.filter(isIn);
    const controlled = now.filter(({ certificate }) => certificate.claims.controlled);
    const others = now.filter((one) => !controlled.includes(one));
    return {
      devices: others,
      ...(controlled.length > 0 && { controlled }),
      removals: removals ?? null,
      passkeys,
      relayProtocol: true,
    };
  }

  /** Whether a device of that account asks this of the relay itself, and was signed in when it last said so. */
  async admits(ask: RelayAsk, at: number, proof: string): Promise<boolean> {
    if (!(Math.abs(this.now() - at) < PROOF_MS)) return false;
    if (!(await verify(ask.from, proof, new TextEncoder().encode(relayWords(ask, at))))) return false;
    const [found] = await this.db.all<{ session: string }>(
      "SELECT session FROM member WHERE account = ? AND id = ? AND seen > ?",
      ...[ask.account, ask.from, this.now() - SAID_MS],
    );
    // One that is only controlled calls nobody. The others would not let it in either.
    if (!found || (ask.to && isOwn(found.session))) return false;
    return !(await this.#removals(ask.account))?.claims.ids.includes(ask.from);
  }

  async addPasskey({ account }: Member, { id, credential, name, root, signIn }: Body<"/api/passkeys/add">) {
    const [all] = await this.db.all<{ count: number }>(
      "SELECT count(*) AS count FROM passkey WHERE account = ?",
      account,
    );
    if (all!.count >= MOST_PASSKEYS) throw new Refusal(429, `An account can have ${MOST_PASSKEYS} passkeys`);
    await this.db.run(
      "INSERT INTO passkey (id, account, credential, name, root, made) VALUES (?, ?, ?, ?, ?, ?)",
      ...[id, account, credential, name, root, this.now()],
    );
    await this.setSignIn({ account }, { signIn });
  }

  async setSignIn({ account }: Pick<Member, "account">, { signIn }: Body<"/api/passkeys/sign-in">): Promise<void> {
    await this.db.run("UPDATE directory SET sign_in = ? WHERE account = ?", signIn, account);
  }

  async removePasskey({ account }: Member, { credential }: Body<"/api/passkeys/remove">): Promise<void> {
    await this.db.run("DELETE FROM passkey WHERE account = ? AND credential = ?", account, credential);
  }

  /**
   * Nobody can know this id without the passkey, so no device is ever told it: one that was removed has the root key,
   * which opens what signs in.
   */
  async openPasskey({ account, id }: Body<"/api/passkeys/open">): Promise<OpenedPasskey> {
    const [found] = await this.db.all<OpenedPasskey>(
      `SELECT passkey.root, sign_in AS signIn FROM passkey JOIN directory USING (account)
       WHERE passkey.account = ? AND id = ? AND sign_in IS NOT NULL`,
      ...[account, id],
    );
    if (!found) throw new Refusal(404, "This passkey is not of an account here. Sign in with your password");
    return found;
  }

  /** The gateway cannot open it. The code in it is good once, so nothing is lost when it is asked for again. */
  async handLogin({ to, sealed }: Body<"/api/login/hand">): Promise<void> {
    await this.db.run("DELETE FROM handed_login WHERE until <= ?", this.now());
    await this.db.run(
      `INSERT INTO handed_login (computer, sealed, until) VALUES (?, ?, ?)
       ON CONFLICT DO UPDATE SET sealed = excluded.sealed, until = excluded.until`,
      ...[to, sealed, this.now() + HANDED_MS],
    );
  }

  async takeLogin({ to }: Body<"/api/login/take">): Promise<HandedLogin> {
    const [found] = await this.db.all<{ sealed: string }>(
      "SELECT sealed FROM handed_login WHERE computer = ? AND until > ?",
      ...[to, this.now()],
    );
    return found ?? null;
  }

  /** Who scanned first is asked about: a second one does not take its place unseen. */
  async askLogin({ to, sealed }: Body<"/api/login/ask">, ip: string): Promise<void> {
    await this.db.run("DELETE FROM asked_login WHERE until <= ?", this.now());
    const [all] = await this.db.all<{ count: number }>("SELECT count(*) AS count FROM asked_login WHERE ip = ?", ip);
    if (all!.count >= MOST_ASKING) throw new Refusal(429, "Too many tries. Wait a few minutes");
    const written = await this.db.run(
      "INSERT INTO asked_login (computer, sealed, ip, until) VALUES (?, ?, ?, ?) ON CONFLICT DO NOTHING",
      ...[to, sealed, ip, this.now() + HANDED_MS],
    );
    if (written === 0) throw new Refusal(409, "This code was scanned already. Show a new one on the computer");
  }

  async askedLogin({ to }: Body<"/api/login/asked">): Promise<HandedLogin> {
    const [found] = await this.db.all<{ sealed: string }>(
      "SELECT sealed FROM asked_login WHERE computer = ? AND until > ?",
      ...[to, this.now()],
    );
    return found ?? null;
  }

  async forget(account: string): Promise<void> {
    await this.db.run("DELETE FROM directory WHERE account = ?", account);
  }

  /** Some accounts of which no device was here for long. They may have been deleted where they are. */
  async quiet(most: number): Promise<string[]> {
    const found = await this.db.all<{ account: string }>(
      `SELECT account FROM directory WHERE NOT EXISTS
         (SELECT 1 FROM member WHERE account = directory.account AND seen > ? AND session NOT LIKE '${OWN}%') ORDER BY random() LIMIT ?`,
      ...[this.now() - LIVES_MS, most],
    );
    return found.map(({ account }) => account);
  }

  /** Whether the list has it. One may have come back while it was removed, or have a certificate that ran out. */
  #isIn({ claims }: Certificate, removals: Removals | undefined): boolean {
    return !removals?.claims.ids.includes(claims.id) && claims.until > this.now();
  }

  async #removals(account: string): Promise<Removals | undefined> {
    const [found] = await this.db.all<{ removals: string | null }>(
      "SELECT removals FROM directory WHERE account = ?",
      account,
    );
    return found?.removals ? (JSON.parse(found.removals) as Removals) : undefined;
  }
}
