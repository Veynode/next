import { certify, createIdentity, createRoot, type Identity, sign, signRemovals } from "@veynode/crypto";
import { type RelayAsk, relayWords } from "@veynode/protocol";
import { Database } from "bun:sqlite";
import { beforeEach, expect, test } from "bun:test";

import { DEVICE_TABLES, LOGIN_TABLE } from "./database";
import { Devices } from "./devices";

const DAY_MS = 86_400_000;
const [root, other, mac, phone] = await Promise.all([createRoot(), createRoot(), createIdentity(), createIdentity()]);
const ada = { account: "ada", session: "one", root: root.publicKey };

let now: number;
let devices: Devices;

beforeEach(() => {
  const sqlite = new Database(":memory:");
  sqlite.run("PRAGMA foreign_keys = ON");
  sqlite.run(DEVICE_TABLES + LOGIN_TABLE);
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

test("a device is removed by the root key, for good, and by a newer list than the last", async () => {
  await register(mac);
  await register(phone);
  const claims = { account: "ada", serial: 1, ids: [phone.publicKey] };
  expect(await statusOf(devices.remove(ada, await signRemovals(other.privateKey, claims)))).toBe(403);
  expect(await listed()).toHaveLength(2);

  const removals = await signRemovals(root.privateKey, claims);
  await devices.remove(ada, removals);
  expect(await listed()).toEqual([mac.publicKey]);
  expect(await statusOf(register(phone))).toBe(403);
  // From a device that has not heard of the first.
  const late = await signRemovals(root.privateKey, { ...claims, ids: [mac.publicKey] });
  expect(await statusOf(devices.remove(ada, late))).toBe(409);
  expect(await devices.list("ada", [])).toMatchObject({ devices: [{}], removals });
});

test("with a new root key nothing of before counts", async () => {
  await register(mac);
  const id = "p".repeat(43);
  const passkey = { id, credential: "credential", name: "iPhone", root: "sealed root", signIn: "sealed sign-in" };
  await devices.addPasskey(ada, passkey);
  await devices.remove(ada, await signRemovals(root.privateKey, { account: "ada", serial: 7, ids: ["gone"] }));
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
