import { verify, wordsOfCopy, wordsOfPassword, wordsOfRecoveryCopy } from "@veynode/crypto";
import { z } from "zod";

import type { Session } from "./accounts";
import type { Database } from "./database";
import { Refusal } from "./refusal";
import type { RootPassword } from "./root-password";

const publicKey = z.string().regex(/^[\w-]{43}$/);
const wrapped = z.string().regex(/^[\w-]{16,4096}$/);
const signature = z.string().max(200);
const first = z.object({ rootPublicKey: publicKey, wrappedRoot: wrapped });
const copy = z.object({ wrappedRoot: wrapped, signature });

/** So soon after the password was typed the root key can be replaced. */
const FRESH_MS = 10 * 60_000;

type Row = { public_key: string; wrapped: string; pending: string | null; recovery: string | null };

/**
 * The root key of each account, in copies that only the person can open: one with the password, one with the recovery
 * code. To replace a copy one has to have opened the key.
 */
export class Roots {
  constructor(private readonly db: Database) {}

  async publicKey(account: string): Promise<string | null> {
    return (await this.#of(account))?.public_key ?? null;
  }

  /** The copy for a password that the root key signed. It takes the place of the other one with `commit`. */
  async keepFor(account: string, { newPassword, wrappedRoot, signature }: RootPassword): Promise<void> {
    const row = await this.#of(account);
    const words = row && (await wordsOfPassword(account, row.wrapped, wrappedRoot, newPassword));
    if (!words || !(await verify(row.public_key, signature, words)))
      throw new Refusal(403, "The account's key did not sign this", "forbidden");
    await this.db.run("UPDATE root SET pending = ? WHERE account = ?", wrappedRoot, account);
  }

  async answer(request: Request, what: string, { account, made, byPassword }: Session): Promise<unknown> {
    const row = await this.#of(account);
    if (what === "anchor" && request.method === "GET") {
      if (!row) throw new Refusal(404, "The account has no key yet", "not-found");
      return {
        rootPublicKey: row.public_key,
        wrappedRoot: row.wrapped,
        ...(row.pending && { pendingWrappedRoot: row.pending }),
        ...(row.recovery && { recoveryWrappedRoot: row.recovery }),
      };
    }
    if (request.method !== "POST") throw new Refusal(404, "There is nothing here");
    const body: unknown = await request.json().catch(() => undefined);
    const read = <T>(schema: z.ZodType<T>): T => {
      const { data } = schema.safeParse(body);
      if (data === undefined) throw new Refusal(400, "This cannot be read");
      return data;
    };
    if (what === "bootstrap") {
      const { rootPublicKey, wrappedRoot } = read(first);
      const made = await this.db.run(
        "INSERT INTO root (account, public_key, wrapped) VALUES (?, ?, ?) ON CONFLICT DO NOTHING",
        ...[account, rootPublicKey, wrappedRoot],
      );
      if (made === 0) throw new Refusal(409, "This account has a key already", "already-bootstrapped");
      return { ok: true };
    }
    if (!row) throw new Refusal(404, "The account has no key yet", "not-found");
    const signed = async ({ signature }: z.infer<typeof copy>, words: Uint8Array<ArrayBuffer>) => {
      if (!(await verify(row.public_key, signature, words)))
        throw new Refusal(403, "The account's key did not sign this", "forbidden");
    };
    switch (what) {
      case "reset": {
        const { rootPublicKey, wrappedRoot } = read(first);
        if (!byPassword || Date.now() - made > FRESH_MS)
          throw new Refusal(403, "Sign in again to replace the account's key", "fresh-required");
        await this.db.run(
          "UPDATE root SET public_key = ?, wrapped = ?, pending = NULL, recovery = NULL WHERE account = ?",
          ...[rootPublicKey, wrappedRoot, account],
        );
        return { ok: true };
      }
      case "wrapped-root/pending": {
        const asked = read(copy);
        await signed(asked, wordsOfCopy(asked.wrappedRoot));
        await this.db.run("UPDATE root SET pending = ? WHERE account = ?", asked.wrappedRoot, account);
        return { ok: true };
      }
      case "wrapped-root/commit": {
        const committed = await this.db.run(
          "UPDATE root SET wrapped = pending, pending = NULL WHERE account = ? AND pending IS NOT NULL",
          account,
        );
        return { committed: committed > 0 };
      }
      case "recovery-root": {
        const asked = read(copy);
        await signed(asked, wordsOfRecoveryCopy(account, row.recovery ?? "", asked.wrappedRoot));
        await this.db.run("UPDATE root SET recovery = ? WHERE account = ?", asked.wrappedRoot, account);
        return { ok: true };
      }
    }
    throw new Refusal(404, "There is nothing here");
  }

  async #of(account: string): Promise<Row | undefined> {
    const [row] = await this.db.all<Row>(
      "SELECT public_key, wrapped, pending, recovery FROM root WHERE account = ?",
      account,
    );
    return row;
  }
}
