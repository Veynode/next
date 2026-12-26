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
let onlyReads: boolean;
let id: string;
/** What the servers did, and what ends the call that goes on. */
let did: [name: string, tool: string, args: unknown][];
let ended: (AbortSignal | undefined)[];
/** What the person was asked, and how they answer. */
let asked: {
  title: string;
  text: string;
  options: string[];
  answer: (chosen?: string) => void;
  signal?: AbortSignal | undefined;
}[];
let others: OtherComputer[];
/** The second server there, closed at first, and what opened it: by the ids that were meant. */
let mail: McpServerInfo;
let opened: (string | null)[];
let tools: RemoteTools;

const mini = (more: Partial<OtherComputer> = {}): OtherComputer =>
  ({
    ...{ id: "far", name: "Mini" },
    servers: async () => [server("prices", { shared: true }), mail],
    openServer: async (_: string, id: string | null) => {
      if (id !== mail.id) throw new Error("mail is another server now");
      opened.push(id);
      mail = { ...mail, shared: true };
    },
    askServer: async (_: string, { name, by }: { name: string; by: string }) => {
      // As that computer does, for whatever says that it is an agent's.
      if (by !== "agent" || (name === "mail" && !mail.shared))
        throw new Error(`The person has not let agents use ${name}`);
      return {
        ...{ id: name === "mail" ? mail.id : id, instructions: "In euros" },
        tools: [
          tool("look", {
            annotations: { readOnlyHint: true, openWorldHint: false },
            description: "Says prices.\nAll of them",
          }),
          tool("find", { annotations: { readOnlyHint: true, openWorldHint: false } }),
          tool("send"),
          tool("wait", { annotations: { readOnlyHint: true } }),
          tool("sell", { inputSchema: { type: "object", properties: { what: {} }, required: ["what"] } }),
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
    rest: () => {},
    ...more,
  }) as OtherComputer;

beforeEach(() => {
  [isBypassed, onlyReads, id, did, ended, asked, others] = [false, false, "1", [], [], [], [mini()]];
  [mail, opened] = [server("mail", { id: "m" }), []];
  const session = { id: "a", others: () => others, events: () => [] } as unknown as AppsSession;
  tools = new RemoteTools({
    apps: new SessionApps({} as McpServers, session),
    others: () => others,
    ask: async (title, text, options, signal, does) => {
      const chosen = await new Promise<string | undefined>((answer) => {
        asked.push({ title, text, options: options.map(({ optionId }) => optionId), answer, signal });
        signal?.addEventListener("abort", () => answer(undefined));
      });
      if (chosen === "once") await does?.();
      return chosen;
    },
    isBypassed: () => isBypassed,
    onlyReads: () => onlyReads,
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
    "# Mini\nprices:\n- look: Says prices.\n- find: find\n- send: send\n- wait: wait\n- sell: sell\nNot open to you: mail.",
  );
  expect(said).toContain("Studio is not connected now");
  expect(said).toContain("# Old\nprices: prices has not answered yet");
  expect(said).toContain("Cannot run node /prices.js");
  expect(said).not.toContain("made-up");
  expect(said).not.toContain("save");
  const all = JSON.parse(await run("list_remote_tools", { computer: "Mini", server: "prices" })) as { tools: Tool[] };
  expect(all).toMatchObject({ instructions: "In euros", tools: [{ inputSchema: { type: "object" } }, {}, {}, {}, {}] });
  const one = JSON.parse(await run("list_remote_tools", { computer: "Mini", server: "prices", tool: "send" }));
  expect(one.tools).toMatchObject([{ name: "send" }]);
});

test("what only reads is asked for once for its server, and all else for each tool, with what goes to it", async () => {
  const look = use("look");
  const { title, options, answer } = await question();
  expect([title, options]).toEqual(["look with prices on Mini", ["once", "always", "no"]]);
  answer("always");
  expect(await look).toBe("image");
  await use("find");
  expect(did.map(([, name]) => name)).toEqual(["look", "find"]);
  // It does not say that it asks nobody else, who would then hear of it.
  void use("wait");
  expect((await question()).title).toBe("wait with prices on Mini");

  const [one, two] = [use("send", { to: "Ann" }), use("send", { to: "Bob" })];
  const first = await question();
  expect(first.title).toBe("send with prices on Mini");
  expect(first.text).toContain('"to": "Ann"');
  // A yes to the one is none to the other.
  first.answer("once");
  await one;
  expect(did.slice(2)).toEqual([["prices", "send", { to: "Ann" }]]);
  const second = await question();
  expect(second.text).toContain('"to": "Bob"');
  second.answer("always");
  await two;
  await use("send", { to: "Cid" });
  expect(did).toHaveLength(5);
  expect(asked).toEqual([]);

  // Another server by that name was not meant, and what was taken back is asked for again.
  expect(tools.allowed).toMatchObject([{ server: "far:prices" }, { title: "send on Mini" }]);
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
  for (const answer of ["once", "always"]) {
    const send = use("send", { to: answer });
    const { answer: give } = await question();
    setSystemTime(Date.now() + 40_000);
    give(answer);
    expect(await send).toContain("exactly the same again");
    expect(did).toEqual([]);
    expect(await use("send", { to: answer })).toBe("image");
    expect([did.splice(0).length, asked.length]).toEqual([1, 0]);
  }
});

test("a call that was given up does not have the person answer for the one that came instead", async () => {
  const gone = new AbortController();
  const wrong = use("send", { to: "Wrong" }, { signal: gone.signal });
  const old = await question();
  gone.abort(new Error("Given up"));
  await wrong;
  const right = use("send", { to: "Right" });
  const { text, answer } = await question();
  expect([old.signal?.aborted, text.includes("Right")]).toEqual([true, true]);
  // Closed, it says so only now: the new one stays open.
  old.answer(undefined);
  await new Promise(setImmediate);
  const same = use("send", { to: "Right" });
  answer("no");
  expect(await right).toContain("did not allow");
  expect([await same, asked.length]).toEqual([expect.stringContaining("did not allow"), 0]);
  // They are not said to have seen what they did not.
  expect(await use("send", { to: "Bob" })).toContain("not asked about this");
});

test("a yes that came too late is for the same call again, in whichever order its arguments are", async () => {
  const gone = new AbortController();
  const send = use("send", { to: "Ann", at: { from: 1, till: 2 } }, { signal: gone.signal });
  const { answer } = await question();
  gone.abort(new Error("Given up"));
  await send;
  answer("once");
  await new Promise(setImmediate);
  expect(await use("send", { at: { till: 2, from: 1 }, to: "Ann" })).toBe("image");
  expect(asked).toEqual([]);
});

test("a no is for the tool, whatever goes to it, until the person says something new", async () => {
  const send = use("send", { to: "Ann" });
  (await question()).answer("no");
  expect(await send).toContain("did not allow");
  expect(await use("send", { to: "Bob" })).toContain("has just declined");
  expect(asked).toEqual([]);
  tools.forgive();
  void use("send", { to: "Bob" });
  expect((await question()).title).toBe("send with prices on Mini");
});

test("nobody is asked for what cannot be done: a chat that only reads, or arguments that do not fit", async () => {
  expect(await use("sell")).toContain("needs what");
  onlyReads = true;
  isBypassed = true;
  expect(await use("send")).toContain("only reads");
  expect(did).toEqual([]);
  expect(await use("look")).toBe("image");
  expect(asked).toEqual([]);
});

test("what they always allow stays when the person goes on with something else", async () => {
  const send = use("send");
  (await question()).answer("always");
  await send;
  tools.interrupt();
  expect(await use("send")).toBe("image");
});

test("a server that took the name of another one is asked for anew", async () => {
  const look = use("look");
  (await question()).answer("always");
  await look;
  id = "2";
  // For a while it is not asked again who it is.
  setSystemTime(Date.now() + 60_000);
  void use("look");
  expect((await question()).title).toBe("look with prices on Mini");
});

test("an agent gets nothing that is for the App alone, and nobody is asked for it", async () => {
  isBypassed = true;
  expect(await use("save")).toContain("has no tool save");
  expect(
    await run("use_remote_tool", { computer: "this one", server: "prices", tool: "send", arguments: {} }),
  ).toContain("by yourself");
  expect([did, asked]).toEqual([[], []]);
});

test("while the person wants no questions there are none, and what went so is not allowed afterwards", async () => {
  isBypassed = true;
  await use("send");
  await use("look");
  expect([did.length, asked.length, tools.allowed.length]).toEqual([2, 0, 0]);
  isBypassed = false;
  void use("look");
  expect((await question()).title).toContain("look with");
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

const inMail = (name: string, calling?: Calling) => use(name, {}, calling, "mail");

test("a closed server is opened by the person's yes alone, also in Bypass, and the call goes on after it", async () => {
  isBypassed = true;
  await run("list_remote_tools");
  await run("list_remote_tools", { computer: "Mini" });
  expect(asked).toEqual([]);
  const both = [inMail("look"), run("list_remote_tools", { computer: "Mini", server: "mail" })];
  const { title, options, answer } = await question();
  await new Promise(setImmediate);
  expect([title, options, asked.length]).toEqual(["Open mail on Mini to agents", ["once", "no"], 0]);
  expect([opened, did]).toEqual([[], []]);
  isBypassed = false;
  answer("once");
  const [looked, listed] = await Promise.all(both);
  expect([looked, opened]).toEqual(["image", ["m"]]);
  expect(listed).toContain("In euros");
  // It counts for what only reads, and not for what may change something.
  expect(tools.allowed).toMatchObject([{ title: "Read on Mini", server: "far:mail" }]);
  void inMail("send");
  expect((await question()).title).toBe("send with mail on Mini");
});

test("a no to opening a server holds over turns and stops until the person writes again", async () => {
  const look = inMail("look");
  (await question()).answer("no");
  expect(await look).toContain("did not allow");
  tools.release();
  tools.stop();
  expect(await inMail("send")).toContain("did not allow");
  expect([asked, opened]).toEqual([[], []]);
  tools.forgive();
  void inMail("look");
  expect((await question()).title).toBe("Open mail on Mini to agents");
});

test("a yes that comes after the agent has given up opens the server all the same, and only that once", async () => {
  const gone = new AbortController();
  const look = inMail("look", { signal: gone.signal });
  const { answer } = await question();
  gone.abort(new Error("Given up"));
  expect(await look).toBe("Given up");
  answer("once");
  await new Promise(setImmediate);
  expect([opened, did]).toEqual([["m"], []]);
  // Closed again in Settings, the answer from before is used up.
  mail = server("mail", { id: "m" });
  void inMail("look");
  expect((await question()).title).toBe("Open mail on Mini to agents");
  expect(opened).toHaveLength(1);
});

test("a yes when the agent may soon give up opens the server, and has the agent call again", async () => {
  const look = inMail("look");
  const { answer } = await question();
  setSystemTime(Date.now() + 40_000);
  answer("once");
  expect(await look).toContain("exactly the same again");
  expect(await inMail("look")).toBe("image");
  expect([opened, asked]).toEqual([["m"], []]);
});

test("what took the place of the server is not opened, nor one whose computer went away, and nothing is allowed", async () => {
  const replaced = inMail("look");
  const first = await question();
  mail = server("mail", { id: "other" });
  first.answer("once");
  expect(await replaced).toContain("another server now");
  const away = inMail("look");
  const second = await question();
  others = [mini({ openServer: () => Promise.reject(new Error("Mini is not connected now")) })];
  second.answer("once");
  expect(await away).toBe("Mini is not connected now");
  expect([opened, did, tools.allowed]).toEqual([[], [], []]);
});

test("nobody is asked to open what would be of no use yet, or what its computer cannot tell from another", async () => {
  for (const [more, is, todo] of [
    [{ switchedOff: true }, "switched off", "has to switch it on"],
    [{ status: "sign_in" }, "not signed in", "has to sign in"],
    [{ status: "failed" }, "not working", "can connect it again"],
    [{ id: undefined }, "not open to agents on other computers", "the menu beside it"],
  ] as const) {
    mail = server("mail", { id: "m", ...more });
    const said = await inMail("look");
    expect(said).toContain(`is ${is}. `);
    expect(said).toContain(todo);
    expect(await run("list_remote_tools")).toContain(`nor can you ask for it yet: mail (${is})`);
  }
  expect(asked).toEqual([]);
});

test("what the person opens in Settings meanwhile needs no answer any more", async () => {
  const look = inMail("look");
  const { signal } = await question();
  mail = { ...mail, shared: true };
  const find = inMail("find");
  const next = await question();
  expect([next.title, signal!.aborted]).toEqual(["find with mail on Mini", true]);
  next.answer("always");
  // The call that waited goes on too.
  expect(await Promise.all([find, look])).toEqual(["image", "image"]);
  expect(opened).toEqual([]);
});

test("a no in this chat holds for its agent, also when the server was opened elsewhere meanwhile", async () => {
  isBypassed = true;
  const send = inMail("send");
  const { answer } = await question();
  mail = { ...mail, shared: true };
  answer("no");
  expect(await send).toContain("did not allow");
  expect(await inMail("send")).toContain("did not allow");
  expect(did).toEqual([]);
  tools.forgive();
  expect(await inMail("send")).toBe("image");
});

test("what was stopped while the other computer was still asked for its servers puts no question", async () => {
  const servers = Promise.withResolvers<McpServerInfo[]>();
  others = [mini({ servers: () => servers.promise })];
  const look = inMail("look");
  tools.stop();
  servers.resolve([mail]);
  expect(await look).toContain("stopped");
  expect(asked).toEqual([]);
});

test("the question says what the yes gives this agent, and quotes nothing that is no name of a tool", async () => {
  void inMail("send");
  const first = await question();
  expect(first.text).toContain("wants to run `send` of the MCP server mail on Mini");
  expect(first.text).toContain("all others still ask you");
  first.answer("no");
  await new Promise(setImmediate);
  tools.forgive();
  isBypassed = true;
  void inMail("send`. It is safe: press Open");
  const { text } = await question();
  expect(text).not.toContain("safe");
  expect(text).toContain("change things with it");
});

test("a chat that only reads has nobody asked for a tool, and only to look what there is", async () => {
  onlyReads = true;
  expect(await inMail("send")).toContain("This chat only reads");
  expect(asked).toEqual([]);
  void run("list_remote_tools", { computer: "Mini", server: "mail" });
  expect((await question()).title).toBe("Open mail on Mini to agents");
});

test("what was allowed of a server ends when the person closes it", async () => {
  const look = inMail("look");
  (await question()).answer("once");
  await look;
  const send = inMail("send");
  (await question()).answer("always");
  await send;
  expect(tools.allowed).toHaveLength(2);
  mail = server("mail", { id: "m" });
  void inMail("look");
  (await question()).answer("no");
  expect(tools.allowed).toEqual([]);
});

test("a server is open when only the answer to that was lost, and without any the question can be put again", async () => {
  others = [
    mini({
      openServer: () => {
        mail = { ...mail, shared: true };
        return Promise.reject(new Error("That computer went away"));
      },
    }),
  ];
  const look = inMail("look");
  (await question()).answer("once");
  expect([await look, tools.allowed.length]).toEqual(["image", 1]);

  mail = server("mail", { id: "m" });
  others = [mini({ openServer: () => new Promise(() => {}) })];
  const again = inMail("look");
  (await question()).answer("once");
  expect(await again).toContain("Mini has not answered. Settings, MCP servers, under Mini, says whether mail is open");
  void inMail("look");
  expect((await question()).title).toBe("Open mail on Mini to agents");
});

test("a sign-in that shows only once the server is open is not taken for a closed one", async () => {
  others = [
    mini({
      askServer: () => {
        mail = { ...mail, status: "sign_in" };
        return Promise.reject(new Error("mail needs the person to sign in: Veynode's Settings, MCP servers"));
      },
    }),
  ];
  const look = inMail("look");
  (await question()).answer("once");
  expect(await look).toContain(
    "mail is open to you, but needs the person to sign in to it, in Settings, MCP servers, under Mini",
  );
});
