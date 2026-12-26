import type { Params } from "@veynode/protocol";
import { beforeEach, expect, test } from "bun:test";

import type { CallOptions, McpServer } from "./server";
import type { McpServers } from "./servers";
import { ServersForOthers } from "./servers-for-others";

let info: { shared?: boolean; switchedOff?: boolean; status: string };
/** The calls that run in the server, by what they were called with, and for whom it is held. */
let running: Map<unknown, AbortSignal>;
let holders: Set<object>;
let works: [sessionId: string, atWork: boolean][];
let servers: ServersForOthers<string>;

beforeEach(() => {
  info = { status: "ready" };
  running = new Map();
  holders = new Set();
  works = [];
  const notes = {
    id: "1",
    get info() {
      return info;
    },
    tools: async () => [],
    toolsToOpen: async () => [],
    use: async () => undefined,
    call: (_: string, { nth }: { nth: number }, { signal }: CallOptions) =>
      new Promise((_resolve, reject) => {
        running.set(nth, signal!);
        signal!.addEventListener("abort", () => reject(new Error("Given up")));
      }),
    hold: (holder: object) => holders.add(holder),
    letGo: (holder: object) => holders.delete(holder),
  } as unknown as McpServer;
  servers = new ServersForOthers({ get: () => notes } as Pick<McpServers, "get">, (...now) => works.push(now));
});

const call = (line: string, nth: number, more: Partial<Params<"server/call">> = {}) => {
  const params = { name: "notes", sessionId: "a", by: "agent", tool: "add", arguments: { nth }, call: "1" } as const;
  const said = servers.call(line, { ...params, ...more }).catch((error: Error) => error.message);
  return said;
};

test("an agent on another computer gets only what the person has opened, and the person all that is theirs", async () => {
  const agent = { name: "notes", by: "agent" } as const;
  await expect(servers.tools(agent)).rejects.toThrow("has not let agents on other computers");
  expect(await call("mini", 1)).toContain("has not let agents on other computers");
  expect(running.size).toBe(0);
  expect(await servers.tools({ name: "notes", by: "person" })).toMatchObject({ id: "1" });
  info = { shared: true, status: "ready" };
  expect(await servers.tools(agent)).toMatchObject({ id: "1" });
  info = { shared: true, switchedOff: true, status: "off" };
  await expect(servers.tools(agent)).rejects.toThrow("switched off");
  info = { shared: true, status: "sign_in" };
  await expect(servers.tools(agent)).rejects.toThrow("sign in");
});

test("a call ends with a word of its own computer only, or with the line, and what was held is let go", async () => {
  info = { shared: true, status: "ready" };
  // Both have named theirs the same.
  const [mini, studio] = [call("mini", 1), call("studio", 2)];
  const person = call("studio", 3, { by: "person", call: "2" });
  expect(holders.size).toBe(2);
  servers.cancel("mini", "1");
  expect(await mini).toBe("Given up");
  expect([2, 3].map((nth) => running.get(nth)!.aborted)).toEqual([false, false]);
  servers.letGo("mini", "a");
  expect(holders.size).toBe(1);
  expect(servers.isAtWork).toBe(true);
  servers.left("studio");
  expect(await Promise.all([studio, person])).toEqual(["Given up", "Given up"]);
  expect([holders.size, servers.isAtWork]).toEqual([0, false]);
});

test("a server that is closed to agents ends what they do in it, and not what the person does", async () => {
  info = { shared: true, status: "ready" };
  const agent = call("mini", 1);
  void call("mini", 2, { by: "person", call: "2" });
  servers.close("notes");
  expect(await agent).toBe("Given up");
  expect([running.get(2)!.aborted, holders.size]).toEqual([false, 0]);
});

test("this computer is at work for an agent until that rests, and not only while a call runs", async () => {
  info = { shared: true, status: "ready" };
  const said = call("mini", 1);
  servers.cancel("mini", "1");
  await said;
  expect([servers.isAtWork, works]).toEqual([true, [["a", true]]]);
  servers.rest("mini", "a");
  expect([servers.isAtWork, works.at(-1)]).toEqual([false, ["a", false]]);
  // What is held stays for the next time.
  expect(holders.size).toBe(1);
});

test("a call that was meant for another server is not done by the one that has its name now", async () => {
  info = { shared: true, status: "ready" };
  expect(await call("mini", 1, { id: "0" })).toContain("another server now");
  expect(running.size).toBe(0);
});
