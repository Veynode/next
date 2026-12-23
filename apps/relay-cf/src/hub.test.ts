import { createIdentity, type Identity, sign } from "@veynode/crypto";
import {
  type Account,
  deviceWords,
  RELAY_PING,
  RELAY_PONG,
  RelayEnd,
  type RelayAsk,
  relayWords,
} from "@veynode/protocol";
import { afterAll, beforeAll, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

/** The Worker as it is deployed, in the runtime of Cloudflare, with a database of its own. */
const folder = mkdtempSync(join(tmpdir(), "veynode-hub-"));
const wrangler = (...args: string[]) =>
  Bun.spawn(["bunx", "wrangler", ...args, "--persist-to", folder], {
    cwd: join(import.meta.dir, ".."),
    env: { ...process.env, CI: "1", WRANGLER_SEND_METRICS: "false", WRANGLER_HIDE_BANNER: "true" },
    stdout: "pipe",
    stderr: "pipe",
  });
let worker: ReturnType<typeof wrangler>;
let service: string;
let said = "";
let told = () => {};
/** What the Worker prints next that is like this. */
async function untilSaid(what: RegExp): Promise<string> {
  for (;;) {
    const found = what.exec(said);
    if (found) {
      said = said.slice(found.index + found[0].length);
      return found[1] ?? "";
    }
    if (worker.exitCode !== null) throw new Error(`The Worker ended: ${await worker.stderr.text()}`);
    await new Promise<void>((resolve) => (told = resolve));
  }
}

beforeAll(async () => {
  await wrangler("d1", "migrations", "apply", "ACCOUNTS", "--local").exited;
  const free = Bun.serve({ port: 0, fetch: () => new Response() });
  const { port } = free;
  await free.stop(true);
  service = `http://127.0.0.1:${port}`;
  const vars = [`ORIGIN:${service}`, "AUTH_SECRET:only-for-this-test-and-of-32-letters"].flatMap((one) => [
    "--var",
    one,
  ]);
  worker = wrangler("dev", "--port", String(port), ...vars);
  void worker.exited.then(() => told());
  void (async () => {
    const letters = new TextDecoder();
    for await (const part of worker.stdout) {
      said += letters.decode(part, { stream: true });
      told();
    }
  })();
  await untilSaid(/Ready on/);
}, 20_000);

afterAll(async () => {
  worker.kill();
  await worker.exited;
  rmSync(folder, { recursive: true, force: true });
});

const ask = async (path: string, body?: object, token?: string) =>
  await fetch(service + path, {
    method: body ? "POST" : "GET",
    headers: token ? { authorization: `Bearer ${token}` } : {},
    ...(body && { body: JSON.stringify(body) }),
  });

async function signIn(email: string, name: string, kind?: "browser"): Promise<Identity & { token: string }> {
  await ask("/api/code", { email });
  const code = await untilSaid(/The code for \S+ is (\d{6})/);
  const identity = await createIdentity();
  const proof = await sign(identity.privateKey, new TextEncoder().encode(deviceWords(service, email, code)));
  const answer = await ask("/api/sign-in", { email, code, device: { id: identity.publicKey, name, kind }, proof });
  return { ...identity, ...((await answer.json()) as { token: string }) };
}

/** A socket, and a wait for what it hears next: a message, or the code it was closed with. */
async function open(device: Identity, what: Omit<RelayAsk, "from"> = {}, signer = device) {
  const whole = { from: device.publicKey, ...what };
  const at = Date.now();
  const proof = await sign(signer.privateKey, new TextEncoder().encode(relayWords(service, whole, at)));
  const socket = new WebSocket(`${service}/api/relay?${new URLSearchParams({ ...whole, at: String(at), proof })}`);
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
  const news = async (kind: "call" | "devices") => {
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

test("a device reaches a computer of its account, and nobody else does", async () => {
  const mac = await signIn("ann@example.com", "Mac");
  const phone = await signIn("ann@example.com", "Phone", "browser");
  const stranger = await signIn("bob@example.com", "Stranger");
  const devices = async () => ((await (await ask("/api/account", undefined, phone.token)).json()) as Account).devices;

  // It is off.
  expect(await (await open(phone, { to: mac.publicKey })).end()).toBe(RelayEnd.off);
  expect(await devices()).toMatchObject([
    { name: "Phone", kind: "browser", relay: false, online: false },
    { name: "Mac", kind: "computer", relay: false, online: false },
  ]);

  const line = await open(mac);
  expect((await line.news("devices")).toSorted()).toEqual([mac.publicKey, phone.publicKey].toSorted());
  line.socket.send(RELAY_PING);
  expect(await line.next()).toBe(RELAY_PONG);
  expect((await devices()).find(({ id }) => id === mac.publicKey)).toMatchObject({ relay: true, online: true });

  // Of another account, or with a key that is not its own.
  expect(await (await open(stranger, { to: mac.publicKey })).end()).toBe(RelayEnd.off);
  expect(await (await open(phone, { to: mac.publicKey }, stranger)).end()).toBe(RelayEnd.signedOut);

  const calling = open(phone, { to: mac.publicKey });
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
  await newer.news("devices");
  expect(await line.end()).toBe(RelayEnd.replaced);

  // Removed from the account: its call ends, and the computer hears who is left.
  await ask("/api/device/remove", { id: phone.publicKey }, mac.token);
  expect(await here.end()).toBe(RelayEnd.signedOut);
  expect(await there.end()).toBe(RelayEnd.over);
  expect(await newer.news("devices")).toEqual([mac.publicKey]);
  expect(await (await open(phone, { to: mac.publicKey })).end()).toBe(RelayEnd.signedOut);
}, 20_000);
