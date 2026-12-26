import type { Stream } from "@veynode/link";
import { type NodeMessage, OLDEST_PROTOCOL, PROTOCOL_VERSION, SERVERS_ELSEWHERE_SINCE } from "@veynode/protocol";
import { afterEach, beforeEach, expect, jest, test } from "bun:test";

import { Others } from "./others";

/** The ways that were opened, each to a node that says what a test has it say. */
let ways: { stream: Stream; heard: { id: number; method: string }[]; isClosed: boolean }[];
let stopped: string[];
let computers: { id: string; name: string; online: boolean }[];
let others: Others;

beforeEach(() => {
  jest.useFakeTimers();
  [ways, stopped, computers] = [[], [], [{ id: "mini", name: "Mini", online: true }]];
  others = new Others({
    computers: () => computers,
    open: () => {
      const way: (typeof ways)[number] = {
        heard: [],
        isClosed: false,
        stream: {
          send: (data) => void way.heard.push(JSON.parse(data as string)),
          close: () => void (way.isClosed = true),
          onMessage: () => {},
          onClose: () => {},
        },
      };
      ways.push(way);
      return way.stream;
    },
    onStopped: (sessionId) => stopped.push(sessionId),
  });
});
afterEach(() => {
  others.stop();
  jest.useRealTimers();
});

const mini = () => others.all("Mac")[0]!;
const say = (message: object, way = ways.at(-1)!) => way.stream.onMessage(JSON.stringify(message as NodeMessage));
const hello = (more: object = {}) =>
  say({
    ...{ event: "hello", protocol: PROTOCOL_VERSION, oldest: OLDEST_PROTOCOL },
    ...{ hasScreen: true, config: { computerUse: true }, ...more },
  });
const click = () =>
  mini().run({
    ...{ sessionId: "a", at: "Mini", tool: "computer_click", args: {}, allowed: [] },
    pointer: { name: "Agent" },
  });
/** What waits goes on up to the next thing that has to come from outside. */
const settled = async () => {
  for (let i = 0; i < 20; i++) await Promise.resolve();
};

test("a computer says itself whether agents may use its apps, and why not", async () => {
  const first = mini().look();
  hello();
  expect(await first).toBeUndefined();
  say({ event: "config", config: { computerUse: false } });
  expect(await mini().look()).toBe("does not let agents use its apps");
  expect(ways).toHaveLength(1);

  for (const [more, why] of [
    [{ hasScreen: false }, "has no apps"],
    // From before agents could use another computer.
    [{ oldest: PROTOCOL_VERSION + 1 }, "another version"],
  ] as const) {
    ways.at(-1)!.stream.onClose();
    const look = mini().look();
    hello(more);
    expect(await look).toContain(why);
  }
  computers = [{ id: "mini", name: "Mini", online: false }];
  expect(await mini().look()).toContain("not connected");
});

test("a line rests when nobody asks anything over it, but not while something is on its way", async () => {
  const doing = [click(), click()];
  hello();
  await settled();
  const [first, second] = ways[0]!.heard;
  say({ id: first!.id, result: { content: [] } });
  expect(await doing[0]).toMatchObject({ content: [] });
  jest.advanceTimersByTime(600_000);
  expect(ways[0]!.isClosed).toBe(false);
  say({ id: second!.id, result: { content: [] } });
  expect(await doing[1]).toMatchObject({ content: [] });
  // Longer than an unused screen stays with the one who had it.
  jest.advanceTimersByTime(60_000);
  expect(ways[0]!.isClosed).toBe(false);
  jest.advanceTimersByTime(60_000);
  expect(ways[0]!.isClosed).toBe(true);
  // It has nothing of an agent here any more, and is not called for that. One whose line broke may not know.
  const tell = () => mini().release({ sessionId: "a", stopped: true });
  tell();
  expect(ways).toHaveLength(1);
  void mini().look();
  ways[1]!.stream.onClose();
  tell();
  expect(ways).toHaveLength(3);
});

test("who waits for a computer that goes away hears that nobody knows whether it was done", async () => {
  const doing = click();
  hello();
  await settled();
  say({ event: "computer_use_stopped", sessionId: "a" });
  expect(stopped).toEqual(["a"]);
  ways[0]!.stream.onClose();
  await expect(doing).rejects.toThrow("may have been done");
});

test("one that would leave out whose server is meant is not asked for any", async () => {
  const tools = () => mini().askServer("server/tools", { name: "notes", sessionId: "a", by: "person" });
  const asked = tools();
  hello({ protocol: SERVERS_ELSEWHERE_SINCE - 1 });
  await expect(asked).rejects.toThrow("Mini has another version");
  expect(ways[0]!.heard).toEqual([]);
  computers = [{ id: "mini", name: "Mini", online: false }];
  await expect(tools()).rejects.toThrow("Mini is not connected now");
});

test("a call that is given up here is given up there too, and one that has not left does not leave", async () => {
  const call = (signal: AbortSignal) =>
    mini().callServer({ name: "notes", sessionId: "a", by: "agent", tool: "add", arguments: {} }, signal);
  const [early, late] = [new AbortController(), new AbortController()];
  const never = call(early.signal);
  early.abort(new Error("Stopped"));
  hello();
  await expect(never).rejects.toThrow("Stopped");
  expect(ways[0]!.heard).toEqual([]);
  const given = call(late.signal);
  await settled();
  late.abort(new Error("Stopped"));
  await expect(given).rejects.toThrow("Stopped");
  await settled();
  const [asked, cancel] = ways[0]!.heard as unknown as { method: string; params: { call: string } }[];
  expect([asked!.method, cancel!.method]).toEqual(["server/call", "server/cancel"]);
  expect(cancel!.params.call).toBe(asked!.params.call);
});

test("a line stays while a server there may keep something for an agent, and rests once that has ended", async () => {
  const call = mini().callServer({ name: "notes", sessionId: "a", by: "agent", tool: "add", arguments: {} });
  hello();
  await settled();
  const answer = () => say({ id: ways[0]!.heard.at(-1)!.id, result: { content: [] } });
  answer();
  await call;
  jest.advanceTimersByTime(600_000);
  expect(ways[0]!.isClosed).toBe(false);
  mini().letGo("a");
  await settled();
  expect(ways[0]!.heard.at(-1)!.method).toBe("server/let_go");
  answer();
  await settled();
  jest.advanceTimersByTime(90_000);
  expect(ways[0]!.isClosed).toBe(true);
});

test("what a computer has is asked for once in a while, kept while it is away, and waited for only shortly", async () => {
  const servers = [
    { name: "notes", shared: true, status: "off" },
    { name: "mail", shared: true, status: "sign_in" },
    { name: "own", status: "ready" },
  ];
  const apps = [{ id: "com.apple.Notes", name: "Notes", runs: false }];
  let isDone = false;
  const first = mini()
    .askOffers()
    .then(() => (isDone = true));
  hello({ servers });
  await settled();
  expect(ways[0]!.heard.map(({ method }) => method)).toEqual(["desktop/apps"]);
  expect([isDone, mini().offers()]).toEqual([false, undefined]);
  jest.advanceTimersByTime(3_000);
  await first;
  // It says so after all, for the next message.
  say({ id: ways[0]!.heard[0]!.id, result: apps });
  await settled();
  expect(mini().offers()).toEqual({ apps, servers: ["notes"], isOld: false });
  await mini().askOffers();
  expect(ways[0]!.heard).toHaveLength(1);
  // Of its servers it tells by itself while there is a line.
  say({ event: "servers", servers: [...servers, { name: "prices", shared: true, status: "off" }] });
  expect(mini().offers()?.servers).toEqual(["notes", "prices"]);

  computers = [{ id: "mini", name: "Mini", online: false }];
  jest.advanceTimersByTime(600_000);
  await mini().askOffers();
  expect(ways).toHaveLength(1);
  expect(mini().offers()).toEqual({ apps, servers: ["notes"], isOld: true });
});

test("no two computers have the same name", () => {
  computers = ["mac", "Mini", "mini"].map((name, i) => ({ id: `${i}abcdef`, name, online: true }));
  expect(others.all("Mac").map(({ name }) => name)).toEqual(["mac (0abc)", "Mini (1abc)", "mini (2abc)"]);
});
