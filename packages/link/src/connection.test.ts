import { createIdentity, createSecret } from "@veynode/crypto";
import { expect, setSystemTime, spyOn, test } from "bun:test";

import { Connection, type Events, MOST_AT_ONCE, type Stream, type Wire } from "./connection";
import { readInvite, writeInvite } from "./invite";

const [laptop, server] = await Promise.all([createIdentity(), createIdentity()]);
const me = (name: string) => ({ name, addresses: [] });

/** What one side was told, and a wait for the next of it. */
function side(ready: Events["ready"] = () => true) {
  const said: string[] = [];
  let told = () => {};
  const say = (what: string) => {
    said.push(what);
    told();
  };
  const streams: Stream[] = [];
  const on: Events = {
    ready: (key, about) => {
      const stays = ready(key, about);
      say(`ready ${about.name}`);
      return stays;
    },
    stream: (stream, why) => {
      streams.push(stream);
      stream.onMessage = (data) => say(typeof data === "string" ? data : `bytes ${[...data].join()}`);
      stream.onClose = () => say("stream closed");
      say(`stream ${why}`);
    },
    forgotten: () => say("forgotten"),
    closed: ({ message }) => say(`closed: ${message}`),
  };
  const until = async (what: string) => {
    while (!said.includes(what)) await new Promise<void>((resolve) => (told = resolve));
  };
  return { on, said, streams, until };
}

/** Two computers on one wire. `seen` is what somebody on the way reads. */
function connect(a = side(), b = side(), invitation?: Uint8Array, admits: () => boolean = () => true) {
  const seen: (string | Uint8Array)[] = [];
  const wireTo = (other: () => Connection): Wire => ({
    send: (data) => {
      seen.push(data);
      queueMicrotask(() => other().hear(data));
    },
    close: () => queueMicrotask(() => other().ended()),
  });
  const one: Connection = Connection.start(
    wireTo(() => two),
    laptop,
    server.publicKey,
    me("Laptop"),
    a.on,
    invitation,
  );
  const two: Connection = Connection.answer(
    wireTo(() => one),
    server,
    me("Server"),
    b.on,
    admits,
  );
  return { a, b, one, two, seen };
}

test("streams carry text and bytes in order, both ways, and nobody on the way can read them", async () => {
  const { a, b, one, seen } = connect();
  await Promise.all([a.until("ready Server"), b.until("ready Laptop")]);
  const stream = one.open("page");
  const back: string[] = [];
  const done = new Promise<void>((resolve) => (stream.onClose = resolve));
  stream.onMessage = (data) => void back.push(String(data));
  const bytes = Uint8Array.of(1, 2);
  stream.send("first");
  stream.send(bytes);
  bytes.fill(9);
  stream.send("last");
  await b.until("last");
  expect(b.said).toEqual(["ready Laptop", "stream page", "first", "bytes 1,2", "last"]);
  b.streams[0]!.send("answer");
  b.streams[0]!.close();
  await done;
  expect(back).toEqual(["answer"]);
  const read = seen.map((data) => (typeof data === "string" ? data : new TextDecoder().decode(data))).join();
  for (const word of ["Laptop", "Server", "first", "answer"]) expect(read).not.toContain(word);
});

test("a long message goes in parts and comes as one, and what is closed on the way is let go", async () => {
  const { a, b, one, seen } = connect();
  await Promise.all([a.until("ready Server"), b.until("ready Laptop")]);
  const [cut, whole] = [one.open("cut"), one.open("whole")];
  const text = "é".repeat(1_600_000);
  cut.send(text);
  whole.send(text);
  whole.send("end");
  await b.until("stream cut");
  b.streams[0]!.close();
  await b.until("end");
  expect(b.said.slice(1).map((what) => (what === text ? "the text" : what))).toEqual([
    "stream cut",
    "stream whole",
    "the text",
    "end",
  ]);
  expect(Math.max(...seen.map(({ length }) => length))).toBeLessThan(MOST_AT_ONCE);
});

test("a computer that is not let in hears nothing, and both ends are told", async () => {
  const { a, b, seen } = connect(side(), side(), undefined, () => false);
  await Promise.all([a.until("closed: The connection was lost"), b.until("closed: This computer is not known here")]);
  expect([...a.said, ...b.said].some((what) => what.startsWith("ready"))).toBe(false);
  // Only the first message was ever sent.
  expect(seen).toHaveLength(1);
});

test("somebody who repeats a first message is never taken for that computer", async () => {
  const { a, b, seen } = connect();
  await Promise.all([a.until("ready Server"), b.until("ready Laptop")]);
  const victim = side();
  const again = Connection.answer({ send: () => {}, close: () => {} }, server, me("Server"), victim.on, () => true);
  again.hear(seen[0]!);
  // A frame of the old conversation does not open in the new one.
  await Bun.sleep(0);
  while (victim.said.length === 0) {
    again.hear(seen.find((data) => typeof data !== "string")!);
    await Bun.sleep(1);
  }
  expect(victim.said).toHaveLength(1);
  expect(victim.said[0]).toStartWith("closed");
});

test("a connection that ends takes its streams with it, and one that forgets says so", async () => {
  const { a, b, one, two } = connect();
  await Promise.all([a.until("ready Server"), b.until("ready Laptop")]);
  one.open("page");
  await b.until("stream page");
  two.forget();
  await a.until("forgotten");
  await b.until("stream closed");
  expect(one.open("late").send("lost")).toBeUndefined();
});

test("a tab whose timers hardly run stays connected", async () => {
  const pings: (() => void)[] = [];
  const timers = spyOn(globalThis, "setInterval").mockImplementation(((ping: () => void) => pings.push(ping)) as never);
  try {
    const { a, b, seen } = connect();
    await Promise.all([a.until("ready Server"), b.until("ready Laptop")]);
    // The computer that was called has its session first, and only its timer runs.
    const [ofServer] = pings;
    for (let at = 1; at <= 6; at++) {
      setSystemTime(Date.now() + 15_000);
      const before = seen.length;
      ofServer!();
      while (seen.length < before + 2) await new Promise((resolve) => setTimeout(resolve));
    }
    expect([...a.said, ...b.said].filter((what) => what.startsWith("closed"))).toEqual([]);
  } finally {
    timers.mockRestore();
    setSystemTime();
  }
});

test("a code brings the key, the secret and the addresses, and nothing else is one", () => {
  const invite = {
    key: server.publicKey,
    secret: createSecret(),
    addresses: ["mini.local:11431", "192.168.1.4:11431"],
  };
  const code = writeInvite(invite);
  expect(readInvite(` ${code}\n`)).toEqual(invite);
  for (const wrong of ["", "hello", code.slice(0, 60), `${code}!`]) expect(readInvite(wrong)).toBeUndefined();
});
