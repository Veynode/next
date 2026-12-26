import { certify, createHandedKey, createIdentity } from "@veynode/crypto";
import {
  AccountClient,
  askByScan,
  askOnPage,
  readAsking,
  readScanned,
  relaySocket,
  type SignedIn,
  wordOfKey,
} from "@veynode/link";
import { afterAll, beforeAll, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { freePort } from "../bench/desktop";
import { serveGateway } from "./gateway";

const home = mkdtempSync(join(tmpdir(), "veynode-gateway-"));
let gateway: ReturnType<typeof serveGateway> | undefined;
let url: string;
const links: string[] = [];
const { log } = console;
const { fetch } = globalThis;

beforeAll(() => {
  let nth = 0;
  // Each from another address, as a proxy on this computer says it: the limits are by address.
  globalThis.fetch = ((at: string, { headers, ...init }: RequestInit) =>
    fetch(at, {
      ...init,
      headers: { ...(headers as object), "x-forwarded-for": `10.0.${++nth >> 8}.${nth & 255}` },
    })) as typeof fetch;
  // It also says who signed in.
  console.log = (text: string) => void (text.includes("token=") && links.push(text));
  const port = freePort();
  url = `http://127.0.0.1:${port}`;
  const options = { host: "127.0.0.1", isOpen: true, trustsProxy: false, home, web: undefined };
  gateway = serveGateway({ ...options, port, url });
});
afterAll(async () => {
  console.log = log;
  globalThis.fetch = fetch;
  await gateway?.stop();
  rmSync(home, { recursive: true });
});

function device(kind: "computer" | "browser", name: string) {
  let kept: SignedIn | undefined;
  const store = { now: () => kept, set: (next: SignedIn | undefined) => void (kept = next) };
  return { store, client: new AccountClient({ kind, store, gateway: url, name: () => name }) };
}
/** Closes with why the relay does not take it, or opens. */
const relay = async ({ store }: ReturnType<typeof device>, ask: { to?: string; answer?: string } = {}) => {
  const socket = new WebSocket(...(await relaySocket(store.now()!, ask)));
  const heard: string[] = [];
  let told = () => {};
  socket.onmessage = ({ data }: MessageEvent<string>) => {
    heard.push(data);
    told();
  };
  const closed = new Promise<number>((resolve) => (socket.onclose = ({ code }) => resolve(code)));
  const next = async (what: string): Promise<string> => {
    for (;;) {
      const index = heard.findIndex((data) => data.includes(what));
      if (index >= 0) return heard.splice(index, 1)[0]!;
      await new Promise<void>((resolve) => (told = resolve));
    }
  };
  const opened = new Promise<void>((resolve) => (socket.onopen = () => resolve()));
  return { socket, closed, next, opened };
};

const email = "ada@example.com";
const password = "correct horse battery";

test("a person's devices sign in, find and reach one another, and one that is removed is out", async () => {
  const [mac, mini, phone] = [device("computer", "Mac"), device("computer", "Mini"), device("browser", "Phone")];
  const first = await mac.client.signUp({ email, password });
  expect(first).toEqual({ state: "in", recoveryCode: expect.stringMatching(/^(\w{4}-){5}\w{4}$/) as string });
  const { code } = await mac.client.loginCode();
  expect(code.replace(` --server ${url}`, "")).toMatch(/^vn_[A-Z2-7]{26}$/);
  expect(await mini.client.peek({ code: `vn login ${code}` })).toEqual({ email });
  await mini.client.join({ code: `vn login ${code}` });
  expect(await mini.client.join({ code }).catch((error: Error) => error.message)).toContain("not valid any more");
  expect(await phone.client.signIn({ email, password })).toEqual({ state: "in" });

  const { devices } = (await mac.client.read())!;
  expect(devices.map(({ name, kind }) => `${name} ${kind}`).toSorted()).toEqual([
    "Mac computer",
    "Mini computer",
    "Phone browser",
  ]);

  const line = await relay(mini);
  await line.next("directory");
  const to = mini.store.now()!.identity.publicKey;
  const calls = await relay(phone, { to });
  const { call } = JSON.parse(await line.next("call")) as { call: string };
  const answers = await relay(mini, { answer: call });
  await Promise.all([calls.opened, answers.opened]);
  calls.socket.send("hello");
  expect(await answers.next("")).toBe("hello");

  await mac.client.removeDevice({ id: phone.store.now()!.identity.publicKey });
  expect(await calls.closed).toBe(4401);
  expect(await phone.client.read()).toBeNull();
  expect(phone.store.now()).toBeUndefined();
  const { directory } = JSON.parse(await line.next("directory")) as { directory: { devices: unknown[] } };
  expect(directory.devices.length).toBeLessThanOrEqual(3);

  await mini.client.signOut();
  expect(await line.closed).toBe(4401);
  expect((await mac.client.read())!.devices).toHaveLength(1);
});

test("a computer that was removed does not come back with a session or a login code it had put aside", async () => {
  const [mac, stolen, phone] = [device("computer", "Mac"), device("computer", "Stolen"), device("browser", "Phone")];
  const fay = "fay@example.com";
  await mac.client.signUp({ email: fay, password });
  await stolen.client.join(await mac.client.loginCode());
  await phone.client.signIn({ email: fay, password });

  const as = (token: string) => async (path: string, body: object) =>
    await globalThis.fetch(url + path, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
      body: JSON.stringify(body),
    });
  const { token, identity, keys, account } = stolen.store.now()!;
  const its = as(token);
  const codeOf = async () => ((await (await its("/api/auth/login-code/guest", {})).json()) as { code: string }).code;
  const spare = await its("/api/auth/login-code/redeem", { code: await codeOf() });
  const code = await codeOf();

  await mac.client.removeDevice({ id: identity.publicKey });
  const another = await createIdentity();
  const certificate = await certify((keys as { root: string }).root, {
    ...{ account, id: another.publicKey, kind: "computer" },
  });
  const back = await as(spare.headers.get("set-auth-token")!)("/api/devices", { certificate, name: "n".repeat(20) });
  expect(back.status).toBe(401);
  expect((await its("/api/auth/login-code/redeem", { code })).status).toBe(401);
  expect((await phone.client.read())!.devices.map(({ name }) => name).toSorted()).toEqual(["Mac", "Phone"]);
});

test("a gateway that makes the login codes itself gets a computer in too", async () => {
  const [mac, mini] = [device("computer", "Mac"), device("computer", "Mini")];
  await mac.client.signUp({ email: "hal@example.com", password });
  const { fetch: whole } = globalThis;
  globalThis.fetch = ((at: string, init: RequestInit) => {
    if (!at.endsWith("/login-code")) return whole(at, init);
    const { sealed } = JSON.parse(init.body as string) as { sealed: string };
    return whole(at, { ...init, body: JSON.stringify({ sealed }) });
  }) as typeof fetch;
  const { code } = await mac.client.loginCode();
  globalThis.fetch = whole;
  expect(code).toMatch(/^vn_[A-Z2-7]{32}\.[A-Z2-7]{32} /);
  await mini.client.join({ code });
  expect((await mac.client.read())!.devices).toHaveLength(2);
});

test("a computer that asks on the page gets a login code that no other one can open", async () => {
  const [phone, mini] = [device("browser", "Phone"), device("computer", "Mini")];
  const eve = "eve-on-page@example.com";
  await phone.client.signUp({ email: eve, password });
  const { page, code } = await askOnPage(url, "Mini & co", false, 5);
  const { key, name } = readAsking(new URL(page).hash)!;
  expect(name).toBe("Mini & co");
  await phone.client.letIn({ key });
  const { sealed } = (await (
    await globalThis.fetch(`${url}/api/login/take`, { method: "POST", body: JSON.stringify({ to: key }) })
  ).json()) as { sealed: string };
  expect(await (await createHandedKey()).open(sealed)).toBeUndefined();
  const handed = await code();
  // A computer that was not updated reads no short one.
  expect(handed).toMatch(/^vn_[A-Z2-7]{32}\./);
  await mini.client.join({ code: handed, gateway: url });
  expect((await phone.client.read())!.devices.map(({ name }) => name).toSorted()).toEqual(["Mini", "Phone"]);
});

test("a phone that scanned a computer is let in there, and only that one", async () => {
  const [mac, phone] = [device("computer", "Mac"), device("browser", "Phone")];
  const gus = "reset-lost@example.com";
  await mac.client.signUp({ email: gus, password });
  const { page, key } = await mac.client.showScan();
  expect(await mac.client.scanned({ key })).toBeNull();
  const to = readScanned(new URL(page).hash)!;
  const { word, code } = await askByScan({ gateway: url }, to, "iPhone", 5);
  // Somebody else who saw the code too neither takes its place nor is let in.
  expect(await askByScan({ gateway: url }, to, "iPhone", 5).catch(String)).toContain("scanned already");
  const asker = (await mac.client.scanned({ key }))!;
  expect([asker.name, wordOfKey(asker.key)]).toEqual(["iPhone", word]);
  await mac.client.letIn({ key: asker.key });
  await phone.client.join({ code: await code(), gateway: url });
  expect((await mac.client.read())!.devices.map(({ name }) => name).toSorted()).toEqual(["Mac", "Phone"]);

  // It never had the password, and still opens the root key; and it goes with the other browsers.
  expect(phone.store.now()!.keys).not.toHaveProperty("root");
  expect((await phone.client.loginCode()).code).toStartWith("vn_");
  await mac.client.changePassword({ current: password, password: "a second long password", others: true });
  expect(await phone.client.read()).toBeNull();
});

test("a new password by mail opens the account only with the recovery code, which counts once", async () => {
  const bob = "bob@example.com";
  const [mac, phone] = [device("computer", "Mac"), device("browser", "Phone")];
  const { recoveryCode } = (await mac.client.signUp({ email: bob, password })) as { recoveryCode: string };
  expect(await phone.client.signIn({ email: bob, password: "not the password" }).catch(String)).toContain("not right");
  expect(await phone.client.forgot({ email: bob }).catch(String)).toContain("log");
  const token = /token=(\S+)/.exec(links.at(-1)!)![1]!;
  const next = "another long password";
  const reset = (email: string) => phone.client.reset({ token, email, password: next });
  expect(await reset("bob2@example.com").catch(String)).toContain("another email");
  expect(await reset(bob)).toEqual({ state: "key-lost" });
  expect(await phone.client.recover({ code: "AAAA-AAAA-AAAA-AAAA-AAAA-AAAA" }).catch(String)).toContain("not right");
  const code = expect.stringMatching(/^(\w{4}-){5}\w{4}$/) as string;
  const recovered = await phone.client.recover({ code: recoveryCode.toLowerCase() });
  expect(recovered).toEqual({ state: "in", recoveryCode: code });
  expect(recovered).not.toEqual({ state: "in", recoveryCode });
  // Whoever finds the device open makes none for themselves.
  expect(await phone.client.recoveryCode({ password }).catch(String)).toContain("not right");
  expect(await phone.client.recoveryCode({ password: next })).toEqual({ code });
  // All of its sessions ended with the reset.
  expect(await mac.client.read()).toBeNull();
});

/** The first time it is asked for this, the gateway does it and the answer is lost. */
const loseAnswer = (path: string) => {
  const { fetch: whole } = globalThis;
  const { warn } = console;
  console.warn = () => {};
  globalThis.fetch = (async (at: string, init: RequestInit) => {
    const answer = await whole(at, init);
    if (!at.endsWith(path)) return answer;
    globalThis.fetch = whole;
    throw new Error("cut off");
  }) as typeof fetch;
  return { [Symbol.dispose]: () => void ((globalThis.fetch = whole), (console.warn = warn)) };
};
const mailedToken = async (client: AccountClient, email: string) => {
  await client.forgot({ email }).catch(() => {});
  return /token=(\S+)/.exec(links.at(-1)!)![1]!;
};
const next = "another long password";

test("a new password whose answer is lost can be sent again, and lets no login code of before in", async () => {
  const gus = "gus@example.com";
  const [mac, phone, old] = [device("computer", "Mac"), device("browser", "Phone"), device("computer", "Old")];
  await mac.client.signUp({ email: gus, password });
  const code = await mac.client.loginCode();
  const token = await mailedToken(phone.client, gus);
  const reset = (password: string) => phone.client.reset({ token, email: gus, password });
  {
    using _ = loseAnswer("/reset-password");
    expect(await reset(next).catch(String)).toContain("cannot be reached");
  }
  expect(await reset("not what was set").catch(String)).toContain("not good any more");
  expect(await reset(next)).toEqual({ state: "key-lost" });
  expect(await old.client.join(code).catch(String)).toContain("not valid any more");
});

test("a recovery that is cut off leaves the person a recovery code, or tells them that they have none", async () => {
  const hal = "recovery-cut@example.com";
  const [mac, phone] = [device("computer", "Mac"), device("browser", "Phone")];
  const { recoveryCode: code } = (await mac.client.signUp({ email: hal, password })) as { recoveryCode: string };
  await phone.client.reset({ token: await mailedToken(phone.client, hal), email: hal, password: next });
  {
    using _ = loseAnswer("/api/devices");
    expect(await phone.client.recover({ code }).catch(String)).toContain("cannot be reached");
  }
  {
    using _ = loseAnswer("/recovery-root");
    expect(await phone.client.recover({ code })).toEqual({ state: "in", codeLost: true });
  }
  expect(await phone.client.recoveryCode({ password: next })).toHaveProperty("code");
});

test("an account whose making was cut off gets its recovery code at the next sign-in", async () => {
  const ivy = "making-cut@example.com";
  const mac = device("computer", "Mac");
  {
    using _ = loseAnswer("/bootstrap");
    expect(await mac.client.signUp({ email: ivy, password }).catch(String)).toContain("cannot be reached");
  }
  expect(await mac.client.signIn({ email: ivy, password })).toHaveProperty("recoveryCode");
  expect(await mac.client.signIn({ email: ivy, password })).toEqual({ state: "in" });
});

test("a computer sets a new password without the one before, and all others have to sign in with it", async () => {
  const joe = "root-sets@example.com";
  const [mac, mini, phone] = [device("computer", "Mac"), device("computer", "Mini"), device("browser", "Phone")];
  const { recoveryCode } = (await mac.client.signUp({ email: joe, password })) as { recoveryCode: string };
  await mini.client.join(await mac.client.loginCode());
  await phone.client.signIn({ email: joe, password });
  const secret = crypto.getRandomValues(new Uint8Array(32));
  await phone.client.addPasskey({ secret, credential: "joe", name: "Phone", password });
  const { account } = mac.store.now()!;
  const code = await mini.client.loginCode();
  const line = await relay(mini);
  await line.opened;

  expect(await phone.client.setPassword({ password: next }).catch(String)).toContain("on a computer");
  await mac.client.setPassword({ password: next });
  expect(await line.closed).toBe(4401);
  expect((await mac.client.read())!.devices.map(({ name }) => name)).toEqual(["Mac"]);
  for (const { client } of [mini, phone]) expect(await client.read()).toBeNull();
  expect(await mini.client.join(code).catch(String)).toContain("not valid any more");
  expect(await phone.client.signIn({ email: joe, password }).catch(String)).toContain("not right");
  expect(await phone.client.signIn({ email: joe, password: next })).toEqual({ state: "in" });
  expect(await device("browser", "Tablet").client.signInWithPasskey({ secret, account })).toEqual({ state: "in" });

  // It is a computer's session, which stays when the browsers go.
  await phone.client.changePassword({ current: next, password: "a third long password", others: true });
  expect(await mac.client.read()).not.toBeNull();
  // The recovery code is as good as before.
  const token = await mailedToken(phone.client, joe);
  expect(await phone.client.reset({ token, email: joe, password: next })).toEqual({ state: "key-lost" });
  expect(await phone.client.recover({ code: recoveryCode })).toHaveProperty("recoveryCode");
});

test("only the account's root key sets a password without the one before, and what it signed counts once", async () => {
  const kim = "root-once@example.com";
  const mac = device("computer", "Mac");
  await mac.client.signUp({ email: kim, password });
  const asked: RequestInit[] = [];
  const { fetch: whole } = globalThis;
  globalThis.fetch = ((at: string, init: RequestInit) => {
    if (at.endsWith("/root-password")) asked.push(init);
    return whole(at, init);
  }) as typeof fetch;
  await mac.client.setPassword({ password: next });
  globalThis.fetch = whole;
  const authorization = `Bearer ${mac.store.now()!.token}`;
  const headers = { "content-type": "application/json", authorization };
  const again = await whole(`${url}/api/auth/root-password`, { ...asked[0], headers });
  expect(again.status).toBe(403);
  expect(await mac.client.read()).not.toBeNull();
});

test("a change of the password that was cut off at its end leaves one that opens the account", async () => {
  const dan = "dan@example.com";
  const [mac, phone] = [device("browser", "Mac"), device("browser", "Phone")];
  await mac.client.signUp({ email: dan, password });
  const second = "a second long password";
  const {
    fetch: whole,
    console: { warn },
  } = globalThis;
  console.warn = () => {};
  globalThis.fetch = ((at: string, init: RequestInit) =>
    at.endsWith("/commit") ? Promise.reject(new Error("cut off")) : whole(at, init)) as typeof fetch;
  await mac.client.changePassword({ current: password, password: second, others: false });
  globalThis.fetch = whole;
  console.warn = warn;
  const again = (current: string) =>
    mac.client.changePassword({ current, password: "a third long password", others: false });
  expect(await again(password).catch(String)).toContain("not right");
  expect(await phone.client.signIn({ email: dan, password: second })).toEqual({ state: "in" });
  await again(second);
  expect(await phone.client.signIn({ email: dan, password: "a third long password" })).toEqual({ state: "in" });
});

test("a passkey signs in without the password, also after that has changed", async () => {
  const eve = "eve@example.com";
  const [mac, phone, tablet] = [device("computer", "Mac"), device("browser", "Phone"), device("browser", "Tablet")];
  await mac.client.signUp({ email: eve, password });
  await phone.client.signIn({ email: eve, password });
  const secret = crypto.getRandomValues(new Uint8Array(32));
  const passkey = { secret, credential: "credential", name: "iPhone" };
  expect(await phone.client.addPasskey({ ...passkey, password: "wrong password" }).catch(String)).toContain(
    "not right",
  );
  await phone.client.addPasskey({ ...passkey, password });
  const [added] = (await phone.client.read())!.passkeys;
  const lost = device("browser", "Lost");
  await lost.client.signIn({ email: eve, password });
  await phone.client.changePassword({ current: password, password: "a new long password", others: true });
  expect(await lost.client.read()).toBeNull();
  const { account } = phone.store.now()!;
  expect(await tablet.client.signInWithPasskey({ secret, account })).toEqual({ state: "in" });
  // A computer stays signed in when the browsers are signed out.
  expect((await mac.client.read())!.devices).toHaveLength(3);
  const { code } = await tablet.client.loginCode();
  expect(code).toStartWith("vn_");

  await tablet.client.removePasskey({ id: added!.id });
  expect((await tablet.client.read())!.passkeys).toEqual([]);

  expect(await tablet.client.delete({ password: "a new long password" })).toEqual({ mailed: false });
  expect(await mac.client.read()).toBeNull();
  const stranger = { secret: crypto.getRandomValues(new Uint8Array(32)), account };
  expect(await phone.client.signInWithPasskey(stranger).catch(String)).toContain("Sign in with your password");
});

test("a computer that is only controlled has nothing that lets it, or another one, further into the account", async () => {
  const [phone, mini, second] = [device("browser", "Phone"), device("computer", "Mini"), device("computer", "Second")];
  const ivy = "ivy@example.com";
  await phone.client.signUp({ email: ivy, password });
  const { code } = await phone.client.controlledCode();
  expect(await mini.client.peek({ code })).toEqual({ email: ivy, controlled: true });
  await mini.client.join({ code });
  expect(await second.client.join({ code }).catch((error: Error) => error.message)).toContain("signed in already");

  const now = mini.store.now()!;
  expect(Object.keys(now.keys)).toEqual(["nameKey"]);
  const headers = { "content-type": "application/json", authorization: `Bearer ${now.token}` };
  const guest = await globalThis.fetch(`${url}/api/auth/login-code/guest`, { method: "POST", headers, body: "{}" });
  expect(guest.status).toBe(401);
  for (const more of [() => mini.client.loginCode(), () => mini.client.controlledCode(), () => mini.client.showScan()])
    expect(await more().catch((error: Error) => error.message)).toContain("only controlled");
  expect((await mini.client.read())!).toMatchObject({
    controlled: true,
    devices: [{ name: "Mini", controlled: true }],
  });

  const theirs = (await phone.client.read())!.devices;
  expect(theirs.map(({ name, controlled }) => `${name} ${controlled}`).toSorted()).toEqual([
    "Mini true",
    "Phone undefined",
  ]);
  const line = await relay(mini);
  await line.next("directory");
  expect(await (await relay(mini, { to: phone.store.now()!.identity.publicKey })).closed).toBe(4401);
  const calls = await relay(phone, { to: now.identity.publicKey });
  const { call } = JSON.parse(await line.next("call")) as { call: string };
  const answers = await relay(mini, { answer: call });
  await Promise.all([calls.opened, answers.opened]);

  await phone.client.removeDevice({ id: now.identity.publicKey });
  expect(await line.closed).toBe(4401);
  expect(await mini.client.read()).toBeNull();
  expect(await mini.client.join({ code }).catch((error: Error) => error.message)).toContain("not valid any more");
});
