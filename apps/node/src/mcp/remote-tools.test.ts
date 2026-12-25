import type { Tool } from "@modelcontextprotocol/client";
import type { McpServerInfo } from "@veynode/protocol";
import { afterEach, beforeEach, expect, setSystemTime, test } from "bun:test";

import type { OtherComputer } from "./other-computer";
import { RemoteTools } from "./remote-tools";
import type { McpServers } from "./servers";
import { type AppsSession, SessionApps } from "./session-apps";
import { type Calling, runTool } from "./tool";

const server = (name: string, more: Partial<McpServerInfo> = {}): McpServerInfo => ({
  ...{ name, target: "node /prices.js --token made-up", pairs: [], status: "ready" },
  ...more,
});
const tool = (name: string, more: Partial<Tool> = {}): Tool => ({ name, inputSchema: { type: "object" }, ...more });

let isBypassed: boolean;
let id: string;
/** What the servers did, and what ends the call that goes on. */
let did: [name: string, tool: string, args: unknown][];
let ended: (AbortSignal | undefined)[];
/** What the person was asked, and how they answer. */
let asked: { title: string; text: string; options: string[]; answer: (chosen?: string) => void }[];
let others: OtherComputer[];
let tools: RemoteTools;

const mini = (more: Partial<OtherComputer> = {}): OtherComputer =>
  ({
    ...{ id: "far", name: "Mini", said: "Mini" },
    servers: async () => [server("prices", { shared: true }), server("mail")],
    askServer: async (_: string, { name, by }: { name: string; by: string }) => {
      // As that computer does, for whatever says that it is an agent's.
      if (by !== "agent" || name !== "prices") throw new Error(`The person has not let agents use ${name}`);
      return {
        ...{ id, instructions: "In euros" },
        tools: [
          tool("look", { annotations: { readOnlyHint: true }, description: "Says prices.\nAll of them" }),
          tool("find", { annotations: { readOnlyHint: true } }),
          tool("send"),
          tool("wait", { annotations: { readOnlyHint: true } }),
          tool("save", { _meta: { ui: { visibility: ["app"] } } }),
        ],
      };
    },
    callServer: ({ name, tool, arguments: args }, signal) => {
      did.push([name, tool, args]);
      ended.push(signal);
      if (tool === "wait")
        return new Promise((_, reject) => signal!.addEventListener("abort", () => reject(signal!.reason)));
      return Promise.resolve({ content: [{ type: "image", data: "AA==", mimeType: "image/png" }] });
    },
    ...more,
  }) as OtherComputer;

beforeEach(() => {
  [isBypassed, id, did, ended, asked, others] = [false, "1", [], [], [], [mini()]];
  const session = { id: "a", others: () => others, events: () => [] } as unknown as AppsSession;
  tools = new RemoteTools({
    apps: new SessionApps({} as McpServers, session),
    others: () => others,
    ask: (title, text, options) =>
      new Promise((answer) => asked.push({ title, text, options: options.map(({ optionId }) => optionId), answer })),
    isBypassed: () => isBypassed,
    onAllowed: () => {},
    patience: 20,
  });
});

afterEach(() => void setSystemTime());

const run = async (name: string, args = {}, calling?: Calling) => {
  const { content } = await runTool(tools.tools(), name, args, calling);
  return content.map((part) => (part.type === "text" ? part.text : part.type)).join("\n");
};
const use = (name: string, args = {}, calling?: Calling, on = "prices") =>
  run("use_remote_tool", { computer: "mini", server: on, tool: name, arguments: args }, calling);
/** The question that comes next. */
const question = async () => {
  while (asked.length === 0) await new Promise(setImmediate);
  return asked.shift()!;
};

test("the list has what is open on each computer and only the names of the rest, whoever does not answer", async () => {
  others.push(
    mini({ name: "Studio", servers: () => Promise.reject(new Error("Studio is not connected now")) }),
    mini({ id: "slow", name: "Old", askServer: () => new Promise(() => {}) }),
    mini({
      ...{ id: "bad", name: "Bad" },
      askServer: () => Promise.reject(new Error("Cannot run node /prices.js --token made-up")),
    }),
  );
  const said = await run("list_remote_tools");
  expect(said).toContain(
    "# Mini\nprices:\n- look: Says prices.\n- find: find\n- send: send\n- wait: wait\nNot open to you: mail.",
  );
  expect(said).toContain("Studio is not connected now");
  expect(said).toContain("# Old\nprices: prices has not answered yet");
  expect(said).toContain("Cannot run node /prices.js");
  expect(said).not.toContain("made-up");
  expect(said).not.toContain("save");
  const all = JSON.parse(await run("list_remote_tools", { computer: "Mini", server: "prices" })) as { tools: Tool[] };
  expect(all).toMatchObject({ instructions: "In euros", tools: [{ inputSchema: { type: "object" } }, {}, {}, {}] });
});

test("what only reads is asked for once for its server, and all else for each tool, with what goes to it", async () => {
  const look = use("look");
  const { title, options, answer } = await question();
  expect([title, options]).toEqual(["Read with prices on Mini", ["always", "no"]]);
  answer("always");
  expect(await look).toBe("image");
  await use("find");
  expect(did.map(([, name]) => name)).toEqual(["look", "find"]);

  const [one, two] = [use("send", { to: "Ann" }), use("send", { to: "Bob" })];
  const first = await question();
  const second = await question();
  expect(first.title).toBe("send with prices on Mini");
  expect(first.text).toContain('"to": "Ann"');
  // A yes to the one is none to the other.
  first.answer("once");
  await one;
  expect(did.slice(2)).toEqual([["prices", "send", { to: "Ann" }]]);
  second.answer("always");
  await two;
  await use("send", { to: "Cid" });
  expect(did).toHaveLength(5);
  expect(asked).toEqual([]);

  // Another server by that name was not meant, and what was taken back is asked for again.
  expect(tools.allowed).toMatchObject([{ server: "prices", of: "far" }, { title: "send on Mini" }]);
  tools.disallow(tools.allowed[1]!.id);
  const again = use("send");
  (await question()).answer("no");
  expect(await again).toContain("did not allow");
  expect(did).toHaveLength(5);
});

test("a yes for this time is for one call, and not for the same one beside it or one that was given up", async () => {
  const gone = new AbortController();
  const [given, ...both] = [use("send", {}, { signal: gone.signal }), use("send"), use("send")];
  const first = await question();
  gone.abort(new Error("Given up"));
  expect(await given).toBe("Given up");
  first.answer("once");
  const second = await question();
  expect(did).toHaveLength(1);
  second.answer("no");
  expect((await Promise.all(both)).map((said) => said.includes("did not allow"))).toEqual([false, true]);
  expect(did).toHaveLength(1);
});

test("what is allowed when the agent may soon give up is done with its next call, without another question", async () => {
  const send = use("send");
  const { answer } = await question();
  setSystemTime(Date.now() + 40_000);
  answer("once");
  expect(await send).toContain("Do the same again");
  expect(did).toEqual([]);
  expect(await use("send")).toBe("image");
  expect(asked).toEqual([]);
});

test("a server that took the name of another one is asked for anew", async () => {
  const look = use("look");
  (await question()).answer("always");
  await look;
  id = "2";
  // For a while it is not asked again who it is.
  setSystemTime(Date.now() + 60_000);
  void use("look");
  expect((await question()).title).toBe("Read with prices on Mini");
});

test("an agent gets neither what is not open, nor what is for the App alone, and nobody is asked for it", async () => {
  isBypassed = true;
  expect(await use("read", {}, {}, "mail")).toContain("has not let agents use mail");
  expect(await use("save")).toContain("has no tool save");
  expect(await run("use_remote_tool", { computer: "this one", server: "prices", tool: "send" })).toContain(
    "by yourself",
  );
  expect([did, asked]).toEqual([[], []]);
});

test("while the person wants no questions there are none, and what went so is not allowed afterwards", async () => {
  isBypassed = true;
  await use("send");
  await use("look");
  expect([did.length, asked.length, tools.allowed.length]).toEqual([2, 0, 0]);
  isBypassed = false;
  void use("look");
  expect((await question()).title).toContain("Read with");
});

test("Stop ends what runs there and all that was allowed, and what waited for an answer is not done", async () => {
  const waiting = use("wait");
  (await question()).answer("always");
  while (did.length === 0) await new Promise(setImmediate);
  const send = use("send");
  const { answer } = await question();
  tools.stop();
  expect(ended[0]!.aborted).toBe(true);
  expect(await waiting).toContain("stopped");
  answer("always");
  expect(await send).toContain("stopped");
  expect([did.length, tools.allowed]).toEqual([1, []]);
});

test("a call that the agent gives up is given up there too", async () => {
  isBypassed = true;
  const gone = new AbortController();
  const waiting = use("wait", {}, { signal: gone.signal });
  while (did.length === 0) await new Promise(setImmediate);
  gone.abort(new Error("Given up"));
  expect(await waiting).toBe("Given up");
});
