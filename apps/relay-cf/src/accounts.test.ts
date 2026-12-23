import { createIdentity, type Identity, sign } from "@veynode/crypto";
import { deviceWords } from "@veynode/protocol";
import { Database } from "bun:sqlite";
import { beforeEach, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { Accounts } from "./accounts";

const ORIGIN = "http://127.0.0.1:11480";
const MIGRATIONS = join(import.meta.dir, "../migrations");

/** What the accounts use of D1, on SQLite. */
function d1(): D1Database {
  const sqlite = new Database(":memory:");
  sqlite.run("PRAGMA foreign_keys = ON");
  for (const file of readdirSync(MIGRATIONS).toSorted()) sqlite.run(readFileSync(join(MIGRATIONS, file), "utf8"));
  const prepare = (sql: string, values: never[] = []) => ({
    bind: (...bound: never[]) => prepare(sql, bound),
    all: async () => {
      const results = sqlite.query(sql).all(...values);
      const { changes, id } = sqlite.query("SELECT changes() AS changes, last_insert_rowid() AS id").get() as Record<
        string,
        number
      >;
      return { success: true, results, meta: { changes, last_row_id: id } };
    },
    run: async () => sqlite.query(sql).run(...values),
    first: async () => sqlite.query(sql).get(...values),
  });
  const batch = async (all: ReturnType<typeof prepare>[]) => {
    const done = [];
    for (const one of all) done.push(await one.all());
    return done;
  };
  return { prepare, batch, exec: async (sql: string) => sqlite.run(sql) } as unknown as D1Database;
}

let codes: string[];
let fails: boolean;
let now: number;
let accounts: Accounts;
let db: D1Database;
let nextIp = 0;
/** Each asks from another address, so that only the limits by email count. */
const nobody = () => ({ token: undefined, ip: `10.0.0.${nextIp++}` });

beforeEach(() => {
  codes = [];
  fails = false;
  now = Date.now();
  db = d1();
  accounts = new Accounts({
    db,
    secret: "a secret of at least thirty-two letters",
    origin: ORIGIN,
    service: ORIGIN,
    hub: () => ({ changed: async () => {}, online: async () => [] }),
    now: () => now,
    mail: async (_, code) => {
      if (fails) throw new Error("no mail");
      codes.push(code);
    },
  });
});

async function signIn(email: string, identity: Identity, name = "Mac") {
  await accounts.sendCode({ email }, nobody());
  const code = codes.at(-1)!;
  const words = new TextEncoder().encode(deviceWords(ORIGIN, email, code));
  const proof = await sign(identity.privateKey, words);
  const { token } = await accounts.signIn(
    { email, code, device: { id: identity.publicKey, name, kind: "computer" }, proof },
    nobody(),
  );
  return { token, ip: "10.1.0.1" };
}

test("a mailed code signs a device in, once, and only the device whose key it is", async () => {
  const [mine, other] = [await createIdentity(), await createIdentity()];
  const caller = await signIn("Ann@example.com", mine);
  expect(await accounts.read(caller)).toEqual({
    email: "ann@example.com",
    devices: [{ id: mine.publicKey, name: "Mac", kind: "computer", seen: now, relay: false, online: false }],
  });

  const code = codes.at(-1)!;
  const proof = await sign(mine.privateKey, new TextEncoder().encode(deviceWords(ORIGIN, "ann@example.com", code)));
  const again = { email: "ann@example.com", code, proof };
  await expect(
    accounts.signIn({ ...again, device: { id: mine.publicKey, name: "Mac", kind: "computer" } }, nobody()),
  ).rejects.toThrow("not right");
  await expect(
    accounts.signIn({ ...again, device: { id: other.publicKey, name: "Mac", kind: "computer" } }, nobody()),
  ).rejects.toThrow("could not show");
});

test("a removed device is signed out, and nobody removes one of another account", async () => {
  const phone = await createIdentity();
  const mac = await signIn("ann@example.com", await createIdentity());
  const lost = await signIn("ann@example.com", phone, "Phone");
  const stranger = await signIn("bob@example.com", await createIdentity());

  await accounts.removeDevice({ id: phone.publicKey }, stranger);
  expect((await accounts.read(lost)).devices).toHaveLength(2);
  await accounts.removeDevice({ id: phone.publicKey }, mac);
  await expect(accounts.read(lost)).rejects.toThrow("signed out");
  expect((await accounts.read(mac)).devices).toHaveLength(1);
});

test("a device that signs in to another account leaves the first", async () => {
  const identity = await createIdentity();
  const first = await signIn("ann@example.com", identity);
  const second = await signIn("bob@example.com", identity);
  await expect(accounts.read(first)).rejects.toThrow("signed out");
  expect((await accounts.read(second)).email).toBe("bob@example.com");
});

test("an account is deleted with a new code only, and all its devices are signed out", async () => {
  const mac = await signIn("ann@example.com", await createIdentity());
  const phone = await signIn("ann@example.com", await createIdentity());
  await expect(accounts.delete({ code: codes.at(-1)! }, mac)).rejects.toThrow("not right");
  await accounts.sendCode({ email: "ann@example.com" }, nobody());
  const counted = async () => (await db.prepare("SELECT key FROM mail_count").all()).results.length;
  const before = await counted();
  await accounts.delete({ code: codes.at(-1)! }, mac);
  await expect(accounts.read(mac)).rejects.toThrow("signed out");
  await expect(accounts.read(phone)).rejects.toThrow("signed out");
  // How many codes that address got is forgotten too.
  expect(await counted()).toBe(before - 1);
});

test("a mail that did not go out is said, and one address gets ten codes an hour", async () => {
  fails = true;
  await expect(accounts.sendCode({ email: "ann@example.com" }, nobody())).rejects.toThrow("could not be sent");
  fails = false;
  for (let i = 0; i < 9; i++) await accounts.sendCode({ email: "ann@example.com" }, nobody());
  await expect(accounts.sendCode({ email: "ann@example.com" }, nobody())).rejects.toThrow("Too many codes");
  await accounts.sendCode({ email: "bob@example.com" }, nobody());
  now += 3_600_001;
  await accounts.sendCode({ email: "ann@example.com" }, nobody());
});

test("a code cannot be guessed", async () => {
  await accounts.sendCode({ email: "ann@example.com" }, nobody());
  const identity = await createIdentity();
  const tries = async (code: string) => {
    const words = new TextEncoder().encode(deviceWords(ORIGIN, "ann@example.com", code));
    const proof = await sign(identity.privateKey, words);
    const device = { id: identity.publicKey, name: "Mac", kind: "computer" as const };
    return await accounts.signIn({ email: "ann@example.com", code, device, proof }, nobody());
  };
  const wrong = codes[0] === "000000" ? "000001" : "000000";
  for (let i = 0; i < 3; i++) await tries(wrong).catch(() => {});
  await expect(tries(codes[0]!)).rejects.toThrow("not right");
});
