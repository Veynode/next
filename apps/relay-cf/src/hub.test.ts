import { certify, createIdentity, createRoot, type Identity, sign, signRemovals } from "@veynode/crypto";
import {
  type Certificate,
  type DeviceKind,
  type Directory,
  RELAY_PING,
  RELAY_PONG,
  RELAY_PROTOCOL,
  RelayEnd,
  type RelayAsk,
  relayWords,
} from "@veynode/protocol";
import { afterAll, beforeAll, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const roots = { ann: await createRoot(), bob: await createRoot(), eve: await createRoot() };
type Account = keyof typeof roots;
/** Those that were deleted, and how often it was asked whether one is. */
const deleted = new Set<string>();
let looked = 0;
/** What the Worker asks of the accounts. A token is here the name of its account. */
const accounts = Bun.serve({
  // Without a host it may get a port that another program has on 127.0.0.1, which then answers instead.
  hostname: "127.0.0.1",
  port: 0,
  fetch: (request) => {
    const account = request.headers.get("authorization")?.slice("Bearer ".length) as Account;
    const { pathname } = new URL(request.url);
    if (pathname === "/mesh/v1/anchor") return Response.json({ rootPublicKey: roots[account].publicKey });
    if (pathname === "/api/auth/delete-user") return Response.json({ message: "Verification email sent" });
    if (pathname.startsWith("/mesh/v1/account-state/")) {
      looked++;
      return Response.json({ state: deleted.has(pathname.split("/").at(-1)!) ? "deleted" : "active" });
    }
    const session = { id: "session", token: account };
    return Response.json(pathname === "/api/auth/list-sessions" ? [session] : { session, user: { id: account } });
  },
});

/** The Worker as it is deployed, in the runtime of Cloudflare, with a database of its own. */
const folder = mkdtempSync(join(tmpdir(), "veynode-hub-"));
const wrangler = (...args: string[]) =>
  Bun.spawn(["bunx", "wrangler", ...args, "--persist-to", folder], {
    cwd: join(import.meta.dir, ".."),
    env: { ...process.env, CI: "1", WRANGLER_SEND_METRICS: "false", WRANGLER_HIDE_BANNER: "true" },
    stdout: "pipe",
    stderr: "pipe",
  });
let worker: ReturnType<typeof wrangler> | undefined;
let gateway: string;

beforeAll(async () => {
  await wrangler("d1", "migrations", "apply", "DEVICES", "--local").exited;
  const free = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch: () => new Response() });
  const { port } = free;
  await free.stop(true);
  gateway = `http://127.0.0.1:${port}/next`;
  const own = `ACCOUNTS_URL:http://127.0.0.1:${accounts.port}`;
  // By itself it looks for a free port for its inspector and takes it later: two that start at once take the same.
  const running = wrangler("dev", "--port", String(port), "--inspector-port", "0", "--var", own);
  worker = running;
  await new Promise<void>((resolve, reject) => {
    void running.exited.then(async () => reject(new Error(`The Worker ended: ${await running.stderr.text()}`)));
    void (async () => {
      let said = "";
      const letters = new TextDecoder();
      for await (const part of running.stdout) {
        said += letters.decode(part, { stream: true });
        if (said.includes("Ready on")) resolve();
      }
    })();
  });
  // Alone 3 seconds, and 30 while two sessions run every check at once. If it fails to start, that is known at once.
}, 90_000);

afterAll(async () => {
  worker?.kill();
  await worker?.exited;
  await accounts.stop(true);
  rmSync(folder, { recursive: true, force: true });
});

const post = async (path: string, body: object, account?: Account) =>
  await fetch(gateway + path, {
    method: "POST",
    headers: account ? { authorization: `Bearer ${account}` } : {},
    body: JSON.stringify(body),
  });

type Device = Identity & { account: Account; certificate: Certificate };
async function device(account: Account, kind: DeviceKind): Promise<Device> {
  const identity = await createIdentity();
  const certificate = await certify(roots[account].privateKey, { account, id: identity.publicKey, kind });
  return { ...identity, account, certificate };
}
/** Says that it is there, and hears of the others: whether each is online. */
async function hello({ account, certificate }: Device): Promise<Record<string, boolean>> {
  const answer = await post("/api/devices", { certificate, name: "its-sealed-name-" }, account);
  return onlineIn((await answer.json()) as Directory);
}
const onlineIn = ({ devices }: Directory) =>
  Object.fromEntries(devices.map(({ certificate, online }) => [certificate.claims.id, online]));

/** A socket, and a wait for what it hears next: a message, or the code it was closed with. */
async function open({ account, publicKey, privateKey }: Device, what: Partial<RelayAsk> = {}, isOld = false) {
  const whole = { account, from: publicKey, ...what };
  const at = Date.now();
  const proof = await sign(privateKey, new Uint8Array(new TextEncoder().encode(relayWords(whole, at))));
  const asked = new URLSearchParams({ ...whole, at: String(at), proof }).toString();
  const socket = isOld
    ? new WebSocket(`${gateway}/api/relay?${asked}`)
    : new WebSocket(`${gateway}/api/relay`, [RELAY_PROTOCOL, Buffer.from(asked).toString("base64url")]);
  socket.binaryType = "arraybuffer";
  const heard: (string | ArrayBuffer | number)[] = [];
  let told = () => {};
  const hear = (one: string | ArrayBuffer | number) => {
    heard.push(one);
    told();
  };
  socket.onmessage = ({ data }) => hear(data);
  socket.onclose = ({ code }) => hear(code);
  const next = async () => {
    while (heard.length === 0) await new Promise<void>((resolve) => (told = resolve));
    return heard.shift()!;
  };
  /** On a line: the next news of this kind. */
  const news = async (kind: "call" | "directory") => {
    for (;;) {
      const one = JSON.parse((await next()) as string);
      if (kind in one) return one[kind];
    }
  };
  /** With which code it is closed. */
  const end = async () => {
    for (;;) {
      const one = await next();
      if (typeof one === "number") return one;
    }
  };
  return { socket, next, news, end };
}

test("a login code is handed to the computer that asks for it", async () => {
  const { publicKey: to } = await createIdentity();
  const sealed = "its-sealed-login-code";
  expect(await (await post("/api/login/take", { to })).json()).toBeNull();
  expect((await post("/api/login/hand", { to, sealed }, "ann")).status).toBe(200);
  expect(await (await post("/api/login/take", { to })).json()).toEqual({ sealed });
});

test("a device reaches a computer of its account, and nobody else does", async () => {
  const [mac, phone] = [await device("ann", "computer"), await device("ann", "browser")];
  const stranger = await device("bob", "computer");
  await hello(mac);
  await hello(stranger);
  const to = mac.publicKey;

  // It is off.
  expect(await hello(phone)).toEqual({ [mac.publicKey]: false, [phone.publicKey]: false });
  expect(await (await open(phone, { to })).end()).toBe(RelayEnd.off);

  // As a program up to 0.2.0-beta.27 does.
  const line = await open(mac, {}, true);
  expect(onlineIn(await line.news("directory"))).toEqual({ [mac.publicKey]: true, [phone.publicKey]: false });
  line.socket.send(RELAY_PING);
  expect(await line.next()).toBe(RELAY_PONG);
  expect(await hello(phone)).toMatchObject({ [mac.publicKey]: true });

  // Of another account, also if it says that it is of this one, or with a key that is not its own.
  expect(await (await open(stranger, { to })).end()).toBe(RelayEnd.off);
  expect(await (await open(stranger, { to, account: "ann" })).end()).toBe(RelayEnd.signedOut);
  expect(await (await open(stranger, { to, account: "ann", from: phone.publicKey })).end()).toBe(RelayEnd.signedOut);

  const calling = open(phone, { to });
  const call = await line.news("call");
  // Only the computer that was called may answer.
  expect(await (await open(phone, { answer: call })).end()).toBe(RelayEnd.over);
  const there = await open(mac, { answer: call });
  const here = await calling;
  here.socket.addEventListener("open", () => {
    here.socket.send("hello");
    here.socket.send(new Uint8Array(1_100_000).fill(7));
    here.socket.send("last");
  });
  expect(await there.next()).toBe("hello");
  expect(new Uint8Array((await there.next()) as ArrayBuffer)).toEqual(new Uint8Array(1_100_000).fill(7));
  expect(await there.next()).toBe("last");
  there.socket.send("back");
  expect(await here.next()).toBe("back");

  // Another line of the same computer takes the place of the first.
  const newer = await open(mac);
  await newer.news("directory");
  expect(await line.end()).toBe(RelayEnd.replaced);

  // Removed from the account: its call ends, and the computer hears who is left.
  const claims = { account: "ann", serial: 1, ids: [phone.publicKey] };
  const removals = await signRemovals(roots.ann.privateKey, claims);
  expect((await post("/api/devices/end", removals, "ann")).status).toBe(200);
  expect(await here.end()).toBe(RelayEnd.signedOut);
  expect(await there.end()).toBe(RelayEnd.over);
  expect(await newer.news("directory")).toMatchObject({ devices: [{ certificate: mac.certificate }], removals });
  expect(await (await open(phone, { to })).end()).toBe(RelayEnd.signedOut);

  // A computer goes, and the others hear it.
  const mini = await device("ann", "computer");
  await hello(mini);
  const other = await open(mini);
  expect(onlineIn(await other.news("directory"))).toMatchObject({ [mac.publicKey]: true });
  newer.socket.close();
  expect(onlineIn(await other.news("directory"))).toMatchObject({ [mac.publicKey]: false });
});

test("an account that is deleted by the link in a mail is forgotten once it is gone, and not before", async () => {
  const mac = await device("eve", "computer");
  await hello(mac);
  const line = await open(mac);
  await line.news("directory");
  expect((await post("/api/auth/delete-user", { password: "hers" }, "eve")).status).toBe(200);
  while (looked === 0) await Bun.sleep(20);
  // The link was not opened yet.
  expect(await hello(mac)).toEqual({ [mac.publicKey]: true });

  deleted.add("eve");
  expect(await line.end()).toBe(RelayEnd.signedOut);
  // Its list is gone: what only a computer of the list may ask is refused.
  expect(await (await open(mac)).end()).toBe(RelayEnd.signedOut);
});

test("a program from before is told to update, and that it is signed out, so that it stops asking", async () => {
  const old = { from: "k".repeat(43), at: Date.now().toString(), proof: "p".repeat(86) };
  const socket = new WebSocket(`${gateway.replace("/next", "")}/api/relay?${new URLSearchParams(old)}`);
  expect(await new Promise((resolve) => (socket.onclose = ({ code }) => resolve(code)))).toBe(RelayEnd.signedOut);
  expect((await fetch(`${gateway}/api/account`, { headers: { authorization: "Bearer ann" } })).status).toBe(401);
  const signIn = await post("/api/sign-in", {});
  expect(signIn.status).toBe(410);
  expect(await signIn.json()).toEqual({ error: expect.stringContaining("npm install -g @veynode/cli") });
});
