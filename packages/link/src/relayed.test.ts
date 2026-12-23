import { createIdentity } from "@veynode/crypto";
import { expect, jest, test } from "bun:test";

import { Connection, type Stream } from "./connection";
import { relayed } from "./relayed";

const KB = 1024;

/** Two ends, and in between a relay that has what was sent until `pass` gives the next of it to the other end. */
async function connect() {
  const [phone, mac] = await Promise.all([createIdentity(), createIdentity()]);
  const me = { name: "One", addresses: [] };
  const underway: { to: "phone" | "mac"; data: string | Uint8Array }[] = [];
  const overTo = (to: "phone" | "mac") =>
    relayed({ send: (data) => void underway.push({ to, data }), close: () => void (ends.closed = true) });
  const ends = { phone: overTo("mac"), mac: overTo("phone"), closed: false };
  let isReady = false;
  const streams: Stream[] = [];
  const said: string[] = [];
  const on = { forgotten: () => void said.push("forgotten"), closed: () => {} };
  const connections = {
    phone: Connection.start(ends.phone.wire, phone, mac.publicKey, me, {
      ...on,
      ready: () => (isReady = true),
      stream: (stream, why) => {
        stream.onMessage = (data) => said.push(`${why} ${data.length}`);
      },
    }),
    mac: Connection.answer(
      ends.mac.wire,
      mac,
      me,
      { ...on, ready: () => true, stream: (stream) => void streams.push(stream) },
      () => true,
    ),
  };
  /** Gives on what is there, once what is sealed has been sent. */
  const pass = async () => {
    await new Promise((resolve) => setTimeout(resolve, 1));
    const next = underway.shift();
    if (!next) return;
    const heard = ends[next.to].hear(next.data);
    if (heard !== undefined) connections[next.to].hear(heard);
  };
  const until = async (is: () => boolean) => {
    while (!is()) await pass();
  };
  await until(() => isReady);
  return { ...connections, ends, underway, said, until };
}

const bytesOf = (underway: { data: string | Uint8Array }[]) => underway.reduce((sum, { data }) => sum + data.length, 0);

test("only a little is on its way, and what is short does not wait for what is long", async () => {
  const { mac, underway, said, until } = await connect();
  const [file, terminal] = [mac.open("file"), mac.open("terminal")];
  file.send(new Uint8Array(1000 * KB));
  file.send("the end");
  terminal.send("a key");
  let most = 0;
  await until(() => {
    most = Math.max(most, bytesOf(underway));
    return said.includes("file 7");
  });
  expect(said).toEqual(["terminal 5", `file ${1000 * KB}`, "file 7"]);
  expect(most).toBeLessThan(500 * KB);
});

test("one that takes nothing any more is still told that it is forgotten, and one that will not catch up is let go", async () => {
  const { mac, ends, underway, said, until } = await connect();
  mac.open("file").send(new Uint8Array(1000 * KB));
  await Bun.sleep(5);
  mac.forget();
  await until(() => said.includes("forgotten"));
  expect(bytesOf(underway)).toBeLessThan(200 * KB);
  expect(ends.closed).toBe(true);

  const other = await connect();
  const stream = other.mac.open("file");
  for (let i = 0; i < 26; i++) stream.send(new Uint8Array(10_000 * KB));
  expect(other.ends.closed).toBe(false);
  stream.send(new Uint8Array(10_000 * KB));
  expect(other.ends.closed).toBe(true);
});

test("the words of a handshake go through as they are", () => {
  const sent: unknown[] = [];
  const { wire, hear } = relayed({ send: (data) => void sent.push(data), close: () => {} });
  wire.send('{"from":1}');
  expect(sent).toEqual(['{"from":1}']);
  expect(hear('{"to":2}')).toBe('{"to":2}');
  expect(hear("12")).toBeUndefined();
});

test("it fills a line and no more than that, also when the line changes", () => {
  jest.useFakeTimers();
  const start = performance.now();
  // 1000 bytes in each ms: a frame waits for those before it, and then travels.
  let delay = 5;
  let free = 0;
  let came = 0;
  const now = () => performance.now() - start;
  const there = relayed({ send: (data) => void setTimeout(() => here.hear(data), delay), close: () => {} });
  const here = relayed({
    send: (data) => {
      free = Math.max(free, now()) + data.length / 1000;
      setTimeout(() => ((came += data.length), there.hear(data)), free - now() + delay);
    },
    close: () => {},
  });
  let longest = 0;
  const next = () => {
    if (here.wire.room!()) return;
    here.wire.send(new Uint8Array(16 * KB));
    longest = Math.max(longest, free - now());
  };
  const goOn = setInterval(next, 1);
  const run = (seconds: number) => {
    [came, longest] = [0, 0];
    jest.advanceTimersByTime(seconds * 1000);
    return came / (seconds * 1_000_000);
  };
  run(2);
  delay = 100;
  run(13);
  expect(run(10)).toBeGreaterThan(0.85);
  expect(longest).toBeLessThan(500);
  clearInterval(goOn);
  jest.useRealTimers();
});
