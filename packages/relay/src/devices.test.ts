import { certify, createIdentity, createRoot, type Identity, sign, signRemovals } from "@veynode/crypto";
import { type RelayAsk, relayWords } from "@veynode/protocol";
import { Database } from "bun:sqlite";
import { beforeEach, expect, test } from "bun:test";

import { ASK_TABLE, DEVICE_TABLES, LOGIN_TABLE } from "./database";
import { Devices } from "./devices";
import { Refusal } from "./refusal";

const DAY_MS = 86_400_000;
const [root, other, mac, phone] = await Promise.all([createRoot(), createRoot(), createIdentity(), createIdentity()]);
const ada = { account: "ada", session: "one", root: root.publicKey };

let now: number;
let devices: Devices;

beforeEach(() => {
  const sqlite = new Database(":memory:");
  sqlite.run("PRAGMA foreign_keys = ON");
  sqlite.run(DEVICE_TABLES + LOGIN_TABLE + ASK_TABLE);
  now = Date.now();
  devices = new Devices(
    {
      all: async <Row>(sql: string, ...values: (string | number | null)[]) => sqlite.query(sql).all(...values) as Row[],
      run: async (sql, ...values) => sqlite.query(sql).run(...values).changes,
    },
    () => now,
  );
});

const sessions = async () => ["one", "two", "three"];
const certificateOf = async ({ publicKey }: Identity, { privateKey } = root, account = "ada") =>
  await certify(privateKey, { account, id: publicKey, kind: "computer" }, now);
const register = async (device: Identity, member = ada, signer = root) =>
  await devices.register(
    member,
    { certificate: await certificateOf(device, signer), name: "its sealed name" },
    sessions,
  );
const listed = async () => (await devices.list("ada", [])).devices.map(({ certificate }) => certificate.claims.id);
const statusOf = async (asked: Promise<unknown>) =>
  await asked.then(
    () => 200,
    (error: { status?: number }) => error.status,
  );

test("only a device that the account's root key vouches for is in the list, and as long as it does", async () => {
  expect(await statusOf(register(phone, ada, other))).toBe(403);
  const certificate = await certificateOf(phone, root, "bob");
  expect(await statusOf(devices.register(ada, { certificate, name: "its sealed name" }, sessions))).toBe(403);
  expect(await listed()).toEqual([]);

  const own = await certificateOf(mac);
  await devices.register(ada, { certificate: own, name: "its sealed name" }, sessions);
  expect(await listed()).toEqual([mac.publicKey]);
  now = own.claims.until;
  expect(await listed()).toEqual([]);
  expect(await statusOf(devices.register(ada, { certificate: own, name: "its sealed name" }, sessions))).toBe(403);
});

test("the others hear of a device that is new or has another name, and not of one that is there again", async () => {
  const certificate = await certificateOf(mac);
  expect(await devices.register(ada, { certificate, name: "its sealed name" }, sessions)).toBe(true);
  now += 1000;
  expect(await devices.register(ada, { certificate, name: "its sealed name" }, sessions)).toBe(false);
  expect(await devices.register(ada, { certificate, name: "another sealed name" }, sessions)).toBe(true);
});

test("a device goes with its session, and one that signs in meanwhile stays", async () => {
  const [tablet, certificate] = [await createIdentity(), await certificateOf(mac)];
  await register(phone, { ...ada, session: "two" });
  now += 1000;
  const only = async () => {
    await register(tablet, { ...ada, session: "three" });
    return ["one"];
  };
  await devices.register(ada, { certificate, name: "its sealed name" }, sessions);
  expect(await listed()).toHaveLength(2);
  now += 1000;
  expect(await devices.register(ada, { certificate, name: "its sealed name" }, only)).toBe(true);
  expect((await listed()).toSorted()).toEqual([mac.publicKey, tablet.publicKey].toSorted());
});

test("no other session takes the place of a device that is there", async () => {
  await register(phone);
  expect(await statusOf(register(phone, { ...ada, session: "two" }))).toBe(403);
  await devices.leave(ada, { id: phone.publicKey });
  expect(await statusOf(register(phone, { ...ada, session: "two" }))).toBe(200);
});

test("a device is removed by the root key, for good, and by a newer list than the last", async () => {
  await register(mac);
  await register(phone, { ...ada, session: "two" });
  const claims = { account: "ada", serial: 1, ids: [phone.publicKey] };
  let ended: unknown;
  const end = async (sessions: unknown) => void (ended = sessions);
  expect(await statusOf(devices.remove(ada, await signRemovals(other.privateKey, claims), end))).toBe(403);
  expect(ended).toBeUndefined();

  const removals = await signRemovals(root.privateKey, claims);
  // It could come back with its session, so it is not said to be gone while it has one.
  expect(await statusOf(devices.remove(ada, removals, () => Promise.reject(new Refusal(429, "No"))))).toBe(429);
  expect(await listed()).toHaveLength(2);
  await devices.remove(ada, removals, end);
  expect(ended).toEqual({ gone: ["two"], kept: ["one", "one"] });
  expect(await listed()).toEqual([mac.publicKey]);
  expect(await statusOf(register(phone))).toBe(403);
  // From a device that has not heard of the first.
  const late = await signRemovals(root.privateKey, { ...claims, ids: [mac.publicKey] });
  expect(await statusOf(devices.remove(ada, late, end))).toBe(409);
  expect(await devices.list("ada", [])).toMatchObject({ devices: [{}], removals });
});

test("with a device goes each session that it, or one whose certificate ran out, is registered with", async () => {
  const [stolen, sharing, spare] = await Promise.all([createIdentity(), createIdentity(), createIdentity()]);
  await register(mac);
  await register(phone, { ...ada, session: "two" });
  await register(stolen, { ...ada, session: "three" });
  await register(sharing, { ...ada, session: "three" });
  // It has the root key, so it says itself how long its certificates are good: this one for a second.
  const lasts = (await certificateOf(spare)).claims.until - now;
  const claims = { account: "ada", id: spare.publicKey, kind: "computer" } as const;
  const certificate = await certify(root.privateKey, claims, now - lasts + 1000);
  await devices.register({ ...ada, session: "four" }, { certificate, name: "its sealed name" }, sessions);
  now += 1000;
  expect(await listed()).not.toContain(spare.publicKey);

  let ended: unknown;
  const removals = await signRemovals(root.privateKey, { account: "ada", serial: 1, ids: [stolen.publicKey] });
  await devices.remove(ada, removals, async ({ gone, kept }) => void (ended = [new Set(gone), new Set(kept)]));
  expect(ended).toEqual([new Set(["three", "four"]), new Set(["one", "two"])]);
  expect((await listed()).toSorted()).toEqual([mac.publicKey, phone.publicKey].toSorted());
});

test("with a new root key nothing of before counts", async () => {
  await register(mac);
  const id = "p".repeat(43);
  const passkey = { id, credential: "credential", name: "iPhone", root: "sealed root", signIn: "sealed sign-in" };
  await devices.addPasskey(ada, passkey);
  const removals = await signRemovals(root.privateKey, { account: "ada", serial: 7, ids: ["gone"] });
  await devices.remove(ada, removals, async () => {});
  expect(await devices.openPasskey({ account: "ada", id })).toEqual({ root: "sealed root", signIn: "sealed sign-in" });
  // One that was removed has the root key: with the id it would be in again.
  expect(JSON.stringify(await devices.list("ada", []))).not.toContain(id);

  expect(await register(phone, { ...ada, root: other.publicKey }, other)).toBe(true);
  expect(await devices.list("ada", [])).toMatchObject({ devices: [{}], removals: null, passkeys: [] });
  expect(await listed()).toEqual([phone.publicKey]);
  expect(await statusOf(devices.openPasskey({ account: "ada", id }))).toBe(404);
});

test("the relay takes what a device signed itself, lately, if it said in the last day that it is signed in", async () => {
  await register(phone);
  const ask = { account: "ada", from: phone.publicKey, to: mac.publicKey };
  const admits = async ({ asked = ask, at = now, signer = phone, says = ask as RelayAsk } = {}) =>
    await devices.admits(
      asked,
      at,
      await sign(signer.privateKey, new Uint8Array(new TextEncoder().encode(relayWords(says, at)))),
    );
  expect(await admits()).toBe(true);
  expect(await admits({ signer: mac })).toBe(false);
  expect(await admits({ says: { account: "ada", from: phone.publicKey } })).toBe(false);
  expect(await admits({ at: now - DAY_MS })).toBe(false);
  expect(await admits({ at: now + DAY_MS })).toBe(false);
  expect(await admits({ at: Number.NaN })).toBe(false);
  // Signed all right, by a device that is not in that account.
  for (const asked of [
    { ...ask, account: "bob" },
    { ...ask, from: mac.publicKey },
  ])
    expect(await admits({ asked, says: asked, signer: asked.from === mac.publicKey ? mac : phone })).toBe(false);

  now += DAY_MS + 3_600_000;
  expect(await admits()).toBe(false);
  await register(phone);
  expect(await admits()).toBe(true);
  await devices.leave({ ...ada, session: "another" }, { id: phone.publicKey });
  expect(await admits()).toBe(true);
  await devices.leave(ada, { id: phone.publicKey });
  expect(await admits()).toBe(false);
});

test("an account is quiet when none of its devices was there for a month", async () => {
  await register(mac);
  now += 20 * DAY_MS;
  await register(phone);
  now += 20 * DAY_MS;
  expect(await devices.quiet(20)).toEqual([]);
  now += 20 * DAY_MS;
  expect(await devices.quiet(20)).toEqual(["ada"]);
});

test("a login code waits for its computer only as long as it is good", async () => {
  await devices.handLogin({ to: mac.publicKey, sealed: "sealed" });
  expect(await devices.takeLogin({ to: phone.publicKey })).toBeNull();
  expect(await devices.takeLogin({ to: mac.publicKey })).toEqual({ sealed: "sealed" });
  now += 10 * 60_000;
  expect(await devices.takeLogin({ to: mac.publicKey })).toBeNull();
});

test("phones that ask from one address are so many at most, until the first ones are forgotten", async () => {
  const ask = (nth: number, ip = "10.0.0.1") => statusOf(devices.askLogin({ to: `key ${nth}`, sealed: "sealed" }, ip));
  for (let nth = 0; nth < 20; nth++) expect(await ask(nth)).toBe(200);
  expect(await ask(20)).toBe(429);
  expect(await ask(20, "10.0.0.2")).toBe(200);
  now += 10 * 60_000;
  expect(await ask(21)).toBe(200);
  expect(await devices.askedLogin({ to: "key 0" })).toBeNull();
});
