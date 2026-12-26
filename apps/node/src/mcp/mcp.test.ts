import type { Stream } from "@veynode/link";
import { afterEach, beforeEach, expect, spyOn, test } from "bun:test";
import type { Method, NodeMessage, Params, Results, SessionEntry, SessionEvent } from "@veynode/protocol";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  symlinkSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { KnownAgents } from "../acp/known-agents";
import { Desktop } from "../bench/desktop";
import { WebPages } from "../bench/web/pages";
import { TerminalClient } from "../bench/terminal-client";
import { Terminals } from "../bench/terminals";
import { serve } from "../server";
import { service } from "./sign-in.fake";
import { Devices } from "../server/devices";
import { AccountStore } from "../store/account-store";
import { ConfigStore } from "../store/config";
import { FolderIconStore } from "../store/folder-icons";
import { ScheduledStore } from "../store/scheduled-store";
import { PushStore } from "../store/push-store";
import { SessionStore } from "../store/session-store";
import { McpConfigStore } from "./config";

// A computer with a desktop: on Linux it has one by this name.
process.env.DISPLAY ||= ":0";

const ORIGIN = "http://127.0.0.1:5330";

/** An MCP server as most still are: it knows `initialize` and nothing of the newest revision. */
const SERVER = `
const ui = (more) => ({ ui: { resourceUri: "ui://prices/view", ...more } });
const tool = (name, more) => ({ name, inputSchema: { type: "object" }, ...more });
const tools = [
  tool("preview", {
    title: "Price preview",
    inputSchema: { type: "object", properties: { discount: { type: "number" }, currency: { default: "EUR" } } },
    _meta: ui(),
  }),
  tool("plain"),
  // An agent has it too, so that it says it is live changes nothing.
  tool("apply", { title: "Apply", _meta: { "veynode/live": true } }),
  tool("send", {}),
  tool("save", { _meta: { ui: { visibility: ["app"] } } }),
  tool("touch", { _meta: { ui: { visibility: ["app"] }, "veynode/live": true } }),
  tool("look", { annotations: { readOnlyHint: true }, _meta: { ui: { visibility: ["app"] } } }),
  tool("secret", { _meta: { ui: { visibility: ["model"] } } }),
  tool("overview", { title: "Overview", _meta: ui({ visibility: ["app"], entrypoints: [null, { type: "thread" }] }) }),
  tool("list", {
    inputSchema: { type: "object", properties: { file: { type: "object" } }, required: ["file"] },
    _meta: { ...ui(), "com.google.antigravity/ui": { entrypoints: [{ type: "file", title: "Price list", extensions: ["PRC"] }] } },
  }),
  tool("asks", {
    inputSchema: { type: "object", required: ["a"] },
    _meta: ui({ visibility: ["app"], entrypoints: [{ type: "global" }] }),
  }),
];
let client;
const answer = {
  initialize: ({ protocolVersion, capabilities }) => {
    client = capabilities;
    return { protocolVersion, capabilities: { tools: {}, resources: {} }, serverInfo: { name: "prices", version: "1" } };
  },
  "tools/list": () => ({ tools }),
  "tools/call": ({ name, arguments: args }) => ({
    content: [{ type: "text", text: name + " " + JSON.stringify(args) + (process.env.TOKEN ?? "") }],
    structuredContent: { shown: "extensions" in client },
  }),
  "resources/list": () => ({ resources: [{ uri: "ui://prices/view", name: "view", _meta: { ui: { csp: { connectDomains: ["https://api.example"] }, permissions: { clipboardWrite: {}, microphone: {} } } } }] }),
  "resources/read": ({ uri }) => ({ contents: [{ uri, mimeType: "text/html;profile=mcp-app", text: "<p>Prices</p>" }] }),
};
require("node:readline").createInterface({ input: process.stdin }).on("line", (line) => {
  const { id, method, params } = JSON.parse(line);
  if (id === undefined) return;
  const say = answer[method];
  const reply = say ? { result: say(params ?? {}) } : { error: { code: -32601, message: "Method not found" } };
  console.log(JSON.stringify({ jsonrpc: "2.0", id, ...reply }));
});
`;

/** An agent that calls the tool its prompt names, and says what it got: its servers, its prompts, the results. */
const AGENT = `
import { existsSync } from "node:fs";
import { agent, methods, ndJsonStream, McpOverAcpCaller } from ${JSON.stringify(import.meta.resolve("@agentclientprotocol/sdk/unstable"))};
const caller = new McpOverAcpCaller();
let servers = [];
agent({ name: "fake" })
  .onNotification(methods.agent.mcp.message, caller.handleNotification)
  .onRequest(methods.agent.initialize, () => ({
    protocolVersion: 1,
    agentCapabilities: { mcpCapabilities: { acp: process.argv[2] !== "old" }, sessionCapabilities: { resume: {} } },
  }))
  .onRequest(methods.agent.session.new, ({ params }) => ((servers = params.mcpServers), { sessionId: "s1" }))
  .onRequest("session/fork", { parse: (params) => params }, ({ params }) => {
    servers = params.mcpServers;
    const mode = { id: "mode", name: "Mode", category: "mode", type: "select", currentValue: "plan" };
    return { sessionId: "s2", configOptions: [{ ...mode, options: [{ value: "plan", name: "Plan" }] }] };
  })
  .onRequest(methods.agent.session.resume, ({ params }) => ((servers = params.mcpServers), {}))
  .onRequest(methods.agent.session.prompt, async ({ params: { sessionId, prompt }, client }) => {
    const update = (update) => client.notify(methods.client.session.update, { sessionId, update });
    const say = (value) =>
      update({ sessionUpdate: "agent_message_chunk", content: { type: "text", text: JSON.stringify(value) } });
    const [, what, name, args] = /^([^ ]+) ?([^ ]*) ?(.*)$/.exec(prompt[0].text) ?? [];
    if (what === "servers") await say(servers.map(({ type, name, command, args, env }) => ({ type, name, command, args, env })));
    // Asks for a server, and works on until that file is there.
    if (what === "add") {
      await caller.request(client, servers.at(-1).serverId, "tools/call", { name: "add_server", arguments: JSON.parse(args) }, { sessionId, toolCallId: "t1" });
      while (!existsSync(name)) await Bun.sleep(5);
    }
    // One of Veynode's own tools.
    if (what === "own")
      await say((await caller.request(client, servers.at(-1).serverId, "tools/call", { name, arguments: JSON.parse(args) }, { sessionId, toolCallId: "t1" })).result.content[0].text);
    if (what === "prompt") await say(prompt.map(({ text }) => text));
    if (what === "tools") await say((await caller.request(client, servers[0].serverId, "tools/list")).result.tools.map(({ name }) => name));
    if (what === "call" || what === "unnamed") {
      await update({ sessionUpdate: "tool_call", toolCallId: "t1", title: name, status: "pending" });
      const options = { sessionId, ...(what === "call" && { toolCallId: "t1" }) };
      await say(await caller.request(client, servers[0].serverId, "tools/call", { name, arguments: args ? JSON.parse(args) : { discount: 20 } }, options));
      await update({ sessionUpdate: "tool_call_update", toolCallId: "t1", status: "completed" });
    }
    return { stopReason: "end_turn" };
  })
  .connect(ndJsonStream(
    new WritableStream({ write: (chunk) => void process.stdout.write(chunk) }),
    Bun.stdin.stream(),
  ));
`;

let home: string;
let node: ReturnType<typeof serve>;
const start = (kind = "new", data = join(home, "data")) =>
  serve({
    port: 0,
    key: "",
    origins: [ORIGIN],
    agents: new KnownAgents(
      [{ id: "fake", name: "Fake", command: () => [process.execPath, join(home, "agent.ts"), kind], signIn: "" }],
      data,
    ),
    store: new SessionStore(data),
    folderIcons: new FolderIconStore(data),
    scheduled: new ScheduledStore(data),
    pushes: new PushStore(data),
    ownPrograms: { git: [process.execPath, join(home, "server.cjs")] },
    terminals: new TerminalClient(data, []),
    desktop: new Desktop(data),
    web: new WebPages({ home: data, own: join(home, "electron"), program: "", page: "" }),
    account: new AccountStore(data),
    gateway: "http://127.0.0.1:1",
    config: new ConfigStore(data),
    peers: { port: 0 },
    mcpServers: new McpConfigStore(data),
  });

beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), "veynode-mcp-"));
  writeFileSync(join(home, "agent.ts"), AGENT);
  writeFileSync(join(home, "server.cjs"), SERVER);
  node = start();
});
afterEach(async () => {
  await node.stop();
  rmSync(home, { recursive: true, force: true });
});

async function browser(at = node) {
  // Bun takes headers here, which the DOM's types do not know.
  const socket = new WebSocket(`ws://127.0.0.1:${at.port}/link`, {
    headers: { origin: ORIGIN },
  } as unknown as string[]);
  const heard: NodeMessage[] = [];
  const waiting = new Set<() => void>();
  socket.onmessage = ({ data }) => {
    heard.push(JSON.parse(String(data)) as NodeMessage);
    for (const look of waiting) look();
  };
  const find = <T>(pick: (message: NodeMessage) => T | undefined) =>
    new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => {
        waiting.delete(look);
        reject(new Error("Not heard"));
      }, 30_000);
      const look = () => {
        const found = heard.map(pick).find((one) => one !== undefined);
        if (found === undefined) return;
        clearTimeout(timer);
        waiting.delete(look);
        resolve(found);
      };
      waiting.add(look);
      look();
    });
  let id = 0;
  const ask = async <M extends Method>(method: M, params: Params<M>): Promise<Results[M]> => {
    const mine = ++id;
    socket.send(JSON.stringify({ id: mine, method, params }));
    const answer = await find((message) => ("id" in message && message.id === mine ? message : undefined));
    if ("error" in answer) throw new Error(answer.error);
    return answer.result as Results[M];
  };
  /** The first entry of the log of this type, of those that fit. */
  const entry = <T extends SessionEntry["type"]>(
    type: T,
    fits: (entry: SessionEvent & Extract<SessionEntry, { type: T }>) => boolean = () => true,
  ) =>
    find((message) => {
      if (!("event" in message) || message.event !== "log") return undefined;
      return message.entries.find((one): one is SessionEvent & Extract<SessionEntry, { type: T }> => {
        return one.type === type && fits(one as unknown as SessionEvent & Extract<SessionEntry, { type: T }>);
      });
    });
  const forget = () => void heard.splice(0);
  /** A turn, and what the agent said in it: not in the one before, which may end only now. */
  const turn = async (sessionId: string, text: string): Promise<unknown> => {
    forget();
    const mine = crypto.randomUUID();
    await ask("session/prompt", { sessionId, id: mine, prompt: [{ type: "text", text }] });
    const begin = (await entry("prompt", (one) => one.id === mine)).seq;
    const end = (await entry("turn_end", (one) => one.seq > begin)).seq;
    // It may come in parts.
    const said = heard
      .flatMap((message) => ("event" in message && message.event === "log" ? message.entries : []))
      .flatMap((one) => (one.type === "update" && one.seq > begin && one.seq < end ? [one.update] : []))
      .map((one) =>
        one.sessionUpdate === "agent_message_chunk" && one.content.type === "text" ? one.content.text : "",
      )
      .join("");
    return said ? JSON.parse(said) : undefined;
  };
  await find((message) => ("event" in message && message.event === "hello" ? true : undefined));
  return { ask, heard, find, entry, forget, turn };
}

/**
 * Why it was refused. Not `expect(…).rejects`: Bun runs everything else inside that call until the answer is there, and
 * the end or the output of an MCP server's process at that moment is sometimes lost. The test then waits for ever.
 */
const refusal = (asked: Promise<unknown>): Promise<string> =>
  asked.then(
    () => "",
    (error: Error) => error.message,
  );

const addPrices = (ask: Awaited<ReturnType<typeof browser>>["ask"]) =>
  ask("server/add", {
    name: "prices",
    config: { command: `"${process.execPath}" "${join(home, "server.cjs")}"`, env: { TOKEN: "!" } },
  });

async function withApp() {
  const page = await browser();
  await addPrices(page.ask);
  const { id: sessionId } = await page.ask("session/create", { agent: "fake", config: {} });
  await page.ask("session/open", { sessionId, after: 0 });
  await page.turn(sessionId, "call preview");
  const { app } = await page.entry("app");
  await page.entry("app_result");
  return { ...page, sessionId, app, appId: app.id };
}

test("an App that comes when its chat was deleted leaves nothing on the disk", async () => {
  const { ask, sessionId } = await withApp();
  const opening = refusal(ask("bench/open", { sessionId, kind: "entry", server: "prices", tool: "overview" }));
  await ask("session/remove", { sessionId });
  expect(await opening).toContain("does not exist");
  expect(existsSync(join(home, "data", "sessions", sessionId))).toBe(false);
});

test("a server is tried when it is added, and what is secret stays on the node", async () => {
  const { ask, find } = await browser();
  await addPrices(ask);
  const ready = await find((message) =>
    "event" in message && message.event === "servers"
      ? message.servers.find(({ status }) => status === "ready")
      : undefined,
  );
  expect(ready).toMatchObject({ name: "prices", status: "ready" });
  // Its name is told, so that the person can change it. Its value is not.
  expect(ready.pairs).toEqual(["TOKEN"]);
  expect(JSON.stringify(ready)).not.toContain('"!"');
  expect(statSync(join(home, "data", "mcp-servers.json")).mode & 0o077).toBe(0);
  await ask("server/add", { name: "broken", config: { command: "/not/there", env: {} } });
  const failed = await find((message) =>
    "event" in message && message.event === "servers"
      ? message.servers.find(({ name, status }) => name === "broken" && status === "failed")
      : undefined,
  );
  expect(failed.error).toBeTruthy();
  expect(await refusal(ask("server/add", { name: "prices", config: { command: "x", env: {} } }))).toContain("already");
});

test("one that is switched off runs for nobody, also after a restart, until it is on again", async () => {
  const { ask, turn, sessionId, appId } = await withApp();
  const look = () => ask("app/call", { sessionId, appId, tool: "look", arguments: {}, pressed: true });
  await look();
  await ask("server/add", { name: "second", config: { command: "/not/there", env: {} } });
  await ask("server/switch", { name: "second", on: false });
  await ask("server/switch", { name: "prices", on: false });
  expect(await refusal(look())).toContain("switched off");
  expect(await turn(sessionId, "servers")).toMatchObject([{ name: "veynode" }]);
  await node.stop();
  node = start();
  const later = await browser();
  const hello = await later.find((message) => ("event" in message && message.event === "hello" ? message : undefined));
  // In the order they came.
  expect(hello.servers).toMatchObject([{ name: "prices", status: "off", switchedOff: true }, { name: "second" }]);
  await later.ask("server/switch", { name: "prices", on: true });
  await later.ask("session/open", { sessionId, after: 0 });
  expect(await later.turn(sessionId, "servers")).toMatchObject([{ name: "prices" }, { name: "veynode" }]);
});

test("a call that brings an App shows it with the agent's own call", async () => {
  const { ask, turn, sessionId, app, appId } = await withApp();
  expect(app).toMatchObject({ toolCallId: "t1", server: "prices", title: "Price preview", input: { discount: 20 } });
  const { events } = await ask("session/open", { sessionId, after: 0 });
  // The server was told that Apps can be shown.
  expect(events.find(({ type }) => type === "app_result")).toMatchObject({
    appId,
    result: { structuredContent: { shown: true } },
  });
  const { url, html } = await ask("app/open", { sessionId, appId });
  expect(html).toBe("<p>Prices</p>");
  expect(url).toMatch(/^http:\/\/app-[0-9a-f]{16}\.localhost:/);
  // By its host name, on any address.
  const at = new URL(url);
  const page = await fetch(`http://127.0.0.1:${node.port}${at.pathname}${at.search}`, { headers: { host: at.host } });
  expect(page.headers.get("content-security-policy")).toContain("connect-src blob: data: https://api.example;");
  expect((await fetch(`http://127.0.0.1:${node.port}/app`)).status).toBe(404);
  expect(await turn(sessionId, "tools")).toEqual(["preview", "plain", "apply", "send", "secret"]);
  expect(await turn(sessionId, "call save")).toMatchObject({ result: { isError: true } });
});

test("an App stays in its chat after a restart, also without its server", async () => {
  const { ask, sessionId, appId } = await withApp();
  await ask("bench/open", { sessionId, kind: "app", appId });
  await ask("server/remove", { name: "prices" });
  await node.stop();
  node = start();
  const later = await browser();
  const { state } = await later.ask("session/open", { sessionId, after: 0 });
  expect(state.bench.tabs.at(-1)).toMatchObject({ kind: "app", appId, title: "Price preview", server: "prices" });
  expect((await later.ask("app/open", { sessionId, appId })).html).toBe("<p>Prices</p>");
  expect(
    await refusal(later.ask("app/call", { sessionId, appId, tool: "look", arguments: {}, pressed: true })),
  ).toContain("any more");
});

test("an App calls only its own tools, and the person is asked before one that changes something", async () => {
  const { ask, heard, entry, forget, turn, sessionId, appId } = await withApp();
  const call = (tool: string, pressed = true) =>
    ask("app/call", { sessionId, appId, tool, arguments: { a: 1 }, pressed });
  const text = (result: Record<string, unknown>) => (result.content as { text: string }[])[0]!.text;
  expect(text(await call("look"))).toBe('look {"a":1}!');
  for (const tool of ["secret", "nothing"]) expect(await refusal(call(tool))).toContain("may not call");

  // What no agent has needs no question. The conversation has it when the person pressed something.
  forget();
  expect(text(await call("save", false))).toBe('save {"a":1}!');
  expect(heard.some((message) => "event" in message && message.event === "log")).toBe(false);
  expect(text(await call("save"))).toBe('save {"a":1}!');
  expect((await entry("update")).update).toMatchObject({ sessionUpdate: "tool_call", title: "Price preview: save" });
  await ask("app/note", { sessionId, appId, text: null, pressed: true });

  forget();
  const declined = call("apply").catch((error: Error) => error.message);
  let asked = await entry("permission");
  expect(asked.toolCall.title).toBe("Price preview: Apply");
  await ask("session/answer", { sessionId, requestId: asked.requestId, answer: { kind: "option", optionId: "no" } });
  expect(await declined).toContain("did not allow");

  // By itself it does not ask again.
  forget();
  expect(await refusal(call("apply", false))).toContain("did not allow");
  const allowed = call("apply");
  asked = await entry("permission");
  // The same again waits for the same answer.
  const again = call("apply", false);
  // A turn that ends meanwhile does not take the question away.
  await ask("session/prompt", { sessionId, id: crypto.randomUUID(), prompt: [{ type: "text", text: "servers" }] });
  await entry("turn_end");
  await ask("session/answer", {
    sessionId,
    requestId: asked.requestId,
    answer: { kind: "option", optionId: "always" },
  });
  expect(text(await allowed)).toBe('apply {"a":1}!');
  expect(await again).toEqual(await allowed);
  // What it goes on doing by itself does not fill the conversation.
  forget();
  expect(text(await call("apply", false))).toBe('apply {"a":1}!');
  await ask("app/note", { sessionId, appId, text: null, pressed: true });
  expect(heard.some((message) => "event" in message && message.event === "log")).toBe(false);
  expect(text(await call("apply"))).toBe('apply {"a":1}!');

  // The agent hears of it once.
  await ask("app/note", { sessionId, appId, text: "20% is chosen", pressed: true });
  const [words, note] = (await turn(sessionId, "prompt")) as string[];
  expect(words).toBe("prompt");
  expect(note).toStartWith('<app name="Price preview" server="prices">\n20% is chosen\n');
  expect(note!.match(/apply\(/g)).toHaveLength(1);
  expect(await entry("prompt")).toMatchObject({ apps: ["Price preview"] });
  expect(await turn(sessionId, "prompt")).toEqual(["prompt"]);
});

test("an App that is only opened on another device does not talk over what the person did in it", async () => {
  const { ask, turn, sessionId, appId } = await withApp();
  const note = (text: string | null, pressed: boolean) => ask("app/note", { sessionId, appId, text, pressed });
  await note("nothing is chosen", false);
  await note("20% is chosen", true);
  await note("nothing is chosen", false);
  await note(null, false);
  const heard = async () => ((await turn(sessionId, "prompt")) as string[]).at(-1);
  expect(await heard()).toContain("20% is chosen");
  // The agent has heard that, and it still holds.
  await note("nothing is chosen", false);
  expect(await heard()).toBe("prompt");
  // Now the person takes it back.
  await note("nothing is chosen", true);
  expect(await heard()).toContain("nothing is chosen");
});

test("an App whose note the person took away can still tell the agent something by itself", async () => {
  const { ask, turn, sessionId, appId } = await withApp();
  await ask("app/note", { sessionId, appId, text: "3 games are on", pressed: false });
  await ask("app/note", { sessionId, appId, text: null });
  expect(await turn(sessionId, "prompt")).toEqual(["prompt"]);
  await ask("app/note", { sessionId, appId, text: "4 games are on", pressed: false });
  expect(((await turn(sessionId, "prompt")) as string[]).at(-1)).toContain("4 games are on");
});

test("what the person does live in an App goes to its server, and into neither the log nor the next prompt", async () => {
  const { ask, heard, forget, turn, sessionId, appId } = await withApp();
  forget();
  const { content } = await ask("app/call", { sessionId, appId, tool: "touch", arguments: { x: 1 }, pressed: true });
  expect(content).toMatchObject([{ text: 'touch {"x":1}!' }]);
  expect(heard.some((message) => "event" in message && message.event === "log")).toBe(false);
  expect(await turn(sessionId, "prompt")).toEqual(["prompt"]);
});

test("a file that an App saves goes to its server whole, and into neither the log nor the next prompt", async () => {
  const { ask, turn, sessionId, appId } = await withApp();
  const save = async (args: Record<string, unknown>) => {
    const { content } = await ask("app/call", { sessionId, appId, tool: "save", arguments: args, pressed: true });
    return (content as { text: string }[])[0]!.text;
  };
  const blob = "UEsDBBQ+/".repeat(5000);
  const page = "A line of a page. ".repeat(5000);
  expect(await save({ name: "report.docx", blob })).toContain(blob);
  expect(await save({ name: "page.html", page })).toContain(page);

  const told = ((await turn(sessionId, "prompt")) as string[])[1]!;
  const log = readFileSync(join(home, "data", "sessions", sessionId, "events.jsonl"), "utf8");
  for (const text of [log, told]) {
    expect(text).toContain("report.docx");
    expect(text).toContain("(45000 characters of data)");
    expect(text).toContain("page.html");
    expect(text).not.toContain(blob.slice(0, 100));
    expect(text.length).toBeLessThan(40_000);
  }
});

test("the person opens an App by themselves where its server declares it, and nothing goes along with their next message", async () => {
  const { ask, find, entry, turn, sessionId } = await withApp();
  const known = (heard: NodeMessage) =>
    "event" in heard && (heard.event === "servers" || heard.event === "hello") && heard.servers[0]?.entries
      ? heard.servers[0]
      : undefined;
  const entries = [{ tool: "overview", title: "Overview" }];
  expect(await find(known)).toMatchObject({ entries });

  const blank = await ask("bench/open", { sessionId, kind: "blank" });
  const open = (tool: string) =>
    ask("bench/open", { sessionId, kind: "entry", server: "prices", tool, instead: blank });
  // One that does not say so, and one that cannot be called without arguments.
  for (const tool of ["preview", "asks"]) expect(await refusal(open(tool))).toContain("does not have this App");
  const tab = await open("overview");
  const { state, events } = await ask("session/open", { sessionId, after: 0 });
  expect(state.bench.tabs).toMatchObject([{ id: tab, kind: "app", title: "Overview", server: "prices" }]);
  expect(events.at(-1)).toMatchObject({ type: "app_result", result: { content: [{ text: "overview {}!" }] } });
  expect(state.notes).toEqual([]);
  // That it has no call says whose it is, so one of an agent that does not name its call has one.
  const lastApp = async () =>
    (await ask("session/open", { sessionId, after: 0 })).events
      .flatMap((one) => (one.type === "app" ? [one.app] : []))
      .at(-1)!;
  expect((await lastApp()).toolCallId).toBeUndefined();
  expect(JSON.stringify(await turn(sessionId, "prompt"))).not.toContain("overview");
  await turn(sessionId, "unnamed preview");
  // Its page is read meanwhile, which may take longer than the turn.
  await entry("app");
  const { id, toolCallId } = await lastApp();
  expect(toolCallId).toBe(id);

  // It is known without starting the server.
  await node.stop();
  node = start();
  expect(await (await browser()).find(known)).toMatchObject({ entries, status: "off" });
});

test("the person opens a file in an App that says it can, which gets what is in it and not where it is", async () => {
  const { ask, find, turn } = await browser();
  const chat = async () => {
    const { id: sessionId, cwd } = await ask("session/create", { agent: "fake", config: {} });
    await ask("session/open", { sessionId, after: 0 });
    return { sessionId, cwd, tools: await turn(sessionId, "tools") };
  };
  await addPrices(ask);
  const opens = [{ tool: "list", title: "Price list", extensions: [".prc"] }];
  await find((heard) => ("event" in heard && heard.event === "servers" && heard.servers[0]?.opens ? true : undefined));
  const other = await chat();
  const { sessionId, cwd, tools } = await chat();
  expect(tools).not.toContain("list");
  const path = join(cwd, "May #1.PRC");
  const large = join(cwd, "large.prc");
  const elsewhere = join(home, "elsewhere.prc");
  for (const [at, text] of [
    [path, "first"],
    [join(cwd, "a.txt"), "text"],
    [elsewhere, "secret"],
  ] as const)
    writeFileSync(at, text);
  writeFileSync(large, Buffer.alloc(10 * 1024 * 1024 + 1));

  const open = (file: string) => ask("bench/open", { sessionId, kind: "entry", server: "prices", tool: "list", file });
  expect(await refusal(open("a.txt"))).toContain("does not have this App");
  expect(await refusal(open(large))).toContain("limit of 10 MiB");
  expect(await refusal(open(elsewhere))).toContain("outside the chat's folder");
  expect(await refusal(open("gone.prc"))).toContain("not there any more");

  const stateOf = async (id: string) => ask("session/open", { sessionId: id, after: 0 });
  const before = await open("May #1.PRC");
  const tab = await open(path);
  const { state, events } = await stateOf(sessionId);
  // The second time it is in the place of the first.
  expect(before).not.toBe(tab);
  expect(state.bench.tabs).toMatchObject([{ id: tab, kind: "app", title: "May #1.PRC" }]);
  const app = events.flatMap((one) => (one.type === "app" ? [one.app] : [])).at(-1)!;
  const { file } = app.input as { file: { name: string; resourceUri: string } };
  expect(file.name).toBe("May #1.PRC");
  expect(file.resourceUri).toMatch(/^antigravity-file:\/\/[0-9a-f-]{36}\/May%20%231\.PRC$/);
  const { type: _, ...result } = events.findLast(({ type }) => type === "app_result")!;
  expect(JSON.stringify([app.input, result])).not.toContain(cwd);

  const read = async (at: string) => {
    const { contents } = await ask("app/read", { sessionId: at, appId: app.id, uri: file.resourceUri });
    return (contents as { blob: string }[]).map(({ blob }) => Buffer.from(blob, "base64").toString());
  };
  expect(await read(sessionId)).toEqual(["first"]);
  writeFileSync(path, "second");
  expect(await read(sessionId)).toEqual(["second"]);
  // Every other address is its server's.
  expect(await ask("app/read", { sessionId, appId: app.id, uri: `${file.resourceUri}x` })).toMatchObject({
    contents: [{ text: "<p>Prices</p>" }],
  });
  await ask("bench/send", { sessionId, tabId: tab, to: other.sessionId });
  expect(await read(other.sessionId)).toEqual(["second"]);
  // What is put there later may lead out of the folder.
  unlinkSync(path);
  symlinkSync(elsewhere, path);
  expect(await refusal(read(other.sessionId))).toContain("not there any more");

  // It is known without starting the server.
  await node.stop();
  node = start();
  const hello = await (
    await browser()
  ).find((heard) => ("event" in heard && heard.event === "hello" ? heard : undefined));
  expect(hello.servers[0]).toMatchObject({ opens, status: "off" });
});

test("an App that starts with the call that brought it gets its result, and nothing runs again", async () => {
  const { ask, heard, forget, sessionId, appId } = await withApp();
  const call = (args: Record<string, unknown>, tool = "preview", starting = true) =>
    ask("app/call", { sessionId, appId, tool, arguments: args, pressed: false, unasked: true, starting });
  forget();
  // What the server takes for what is not said is the same. Its page may load again, in another place.
  for (let start = 0; start < 2; start++)
    expect(await call({ discount: 20, currency: "EUR" })).toMatchObject({ structuredContent: { shown: true } });
  expect(await refusal(call({ discount: 30, currency: "EUR" }))).toContain("has not used the App");
  expect(await refusal(call({ discount: 20 }, "apply"))).toContain("has not used the App");
  expect(await refusal(call({ discount: 20 }, "preview", false))).toContain("has not used the App");
  expect(heard.some((message) => "event" in message && message.event === "log")).toBe(false);
});

test("a question of an App goes with its tab, and what is always allowed is still that after a restart", async () => {
  const { ask, entry, forget, heard, sessionId, appId } = await withApp();
  const apply = { sessionId, appId, tool: "apply", arguments: {}, pressed: false };
  const tab = await ask("bench/open", { sessionId, kind: "app", appId });
  forget();
  // One that nobody has touched asks nothing.
  expect(await refusal(ask("app/call", { ...apply, unasked: true }))).toContain("has not used the App");
  expect(heard.some((message) => "event" in message && message.event === "log")).toBe(false);
  const closed = refusal(ask("app/call", apply));
  const { requestId } = await entry("permission");
  await ask("bench/open", { sessionId, kind: "details" });
  await ask("bench/close", { sessionId, tabIds: [tab] });
  expect(await closed).toContain("did not allow");
  expect(await entry("answer")).toMatchObject({ requestId, answer: { kind: "cancelled" } });

  // One in the conversation itself has no tab, and waits whatever happens to the others.
  forget();
  const inTalk = refusal(ask("app/call", { ...apply, tool: "plain" }));
  const waits = await entry("permission");
  await ask("bench/close", { sessionId, tabIds: ["details"] });
  await ask("session/answer", {
    sessionId,
    requestId: waits.requestId,
    answer: { kind: "option", optionId: "no" },
  });
  expect(await inTalk).toContain("did not allow");
  expect(await entry("answer")).toMatchObject({ answer: { kind: "option" } });

  // Nobody said no: it asks again when it is back.
  await ask("bench/reopen", { sessionId });
  await ask("bench/open", { sessionId, kind: "app", appId });
  forget();
  const allowed = ask("app/call", apply);
  const again = await entry("permission");
  const answer = { kind: "option" as const, optionId: "always" };
  await ask("session/answer", { sessionId, requestId: again.requestId, answer });
  await allowed;
  // One that waits when the node stops was no work of the agent's.
  forget();
  void ask("app/call", { ...apply, tool: "send" }).catch(() => {});
  await entry("permission");
  await node.stop();
  node = start();
  const later = await browser();
  await later.ask("session/open", { sessionId, after: 0 });
  expect(await later.ask("app/call", apply)).toEqual(await allowed);
  expect(later.heard.some((message) => JSON.stringify(message).includes("was restarted"))).toBe(false);
});

test("what an App may always do can be taken back for good, and a new server by the same name does not get it", async () => {
  const { ask, entry, find, forget, sessionId, appId } = await withApp();
  const apply = { sessionId, appId, tool: "apply", arguments: {}, pressed: true };
  const always = async (page: { ask: typeof ask; entry: typeof entry; forget: typeof forget }) => {
    page.forget();
    const done = page.ask("app/call", apply);
    const { requestId } = await page.entry("permission");
    await page.ask("session/answer", { sessionId, requestId, answer: { kind: "option", optionId: "always" } });
    await done;
  };
  const allowedNow = async (page: { ask: typeof ask }) =>
    (await page.ask("session/open", { sessionId, after: 0 })).state.allowed;
  await always({ ask, entry, forget });
  const [one] = (await allowedNow({ ask }))!;
  expect(one).toMatchObject({ title: "Apply", about: "app", server: "prices" });
  forget();
  await ask("session/disallow", { sessionId, id: one!.id });
  expect(await find((said) => ("event" in said && said.event === "state" ? said.state.allowed : undefined))).toEqual(
    [],
  );

  await node.stop();
  node = start();
  const later = await browser();
  expect(await allowedNow(later)).toEqual([]);
  await always(later);
  expect(await allowedNow(later)).toHaveLength(1);
  await later.ask("server/remove", { name: "prices" });
  expect(await allowedNow(later)).toEqual([]);
  await addPrices(later.ask);
  expect(await allowedNow(later)).toEqual([]);
  await always(later);
});

test("a server stays open to other computers over a restart, but not once it is another program", async () => {
  const { ask } = await browser();
  await addPrices(ask);
  await ask("server/share", { name: "prices", on: true });
  await node.stop();
  node = start();
  const later = await browser();
  const isShared = () => later.ask("server/tools", { name: "prices", sessionId: "a", by: "agent" });
  expect((await isShared()).tools).not.toBeEmpty();
  const command = `"${process.execPath}" "${join(home, "server.cjs")}"`;
  await later.ask("server/edit", { name: "prices", config: { command, env: { MORE: "1" } } });
  expect((await isShared()).tools).not.toBeEmpty();
  await later.ask("server/edit", { name: "prices", config: { command: `${command} other`, env: {} } });
  expect(await refusal(isShared())).toContain("has not let agents on other computers");
});

/** A way to a node, as another computer of the account has it. */
function wayTo(port: number): Stream {
  const socket = new WebSocket(`ws://127.0.0.1:${port}/link`, { headers: { origin: ORIGIN } } as unknown as string[]);
  const isOpen = new Promise<void>((resolve) => socket.addEventListener("open", () => resolve()));
  const stream: Stream = {
    send: (said) => void isOpen.then(() => socket.send(String(said))),
    close: () => socket.close(),
    onMessage: () => {},
    onClose: () => {},
  };
  socket.onmessage = ({ data }) => stream.onMessage(String(data));
  socket.onclose = () => stream.onClose();
  return stream;
}

test("an App of another computer's server works here, and is not taken for one of the server with that name here", async () => {
  const far = start("new", join(home, "far"));
  const list = spyOn(Devices.prototype, "list").mockReturnValue([{ id: "far", name: "Mini", online: true }]);
  const open = spyOn(Devices.prototype, "open").mockImplementation(() => wayTo(far.port!));
  try {
    const there = await browser(far);
    await there.ask("server/add", {
      name: "prices",
      config: { command: `"${process.execPath}" "${join(home, "server.cjs")}"`, env: { TOKEN: " there" } },
    });
    const { ask, entry, forget, turn, sessionId, appId: ownApp } = await withApp();
    forget();
    const blank = await ask("bench/open", { sessionId, kind: "blank" });
    const entryOf = { sessionId, kind: "entry", server: "prices", of: "far", tool: "overview" } as const;
    const tab = await ask("bench/open", { ...entryOf, instead: blank });
    const { state } = await ask("session/open", { sessionId, after: 0 });
    expect(state.bench.tabs).toMatchObject([{ id: tab, kind: "app", server: "far:prices" }]);
    const { app } = await entry("app", (one) => one.app.server === "far:prices");
    expect(await entry("app_result", (one) => one.appId === app.id)).toMatchObject({
      result: { content: [{ text: "overview {} there" }] },
    });
    const pageOf = async (appId: string) => new URL((await ask("app/open", { sessionId, appId })).url).hostname;
    expect(await pageOf(app.id)).not.toBe(await pageOf(ownApp));

    // What it may always do, the one of that name here may not.
    const press = (appId: string) => ask("app/call", { sessionId, appId, tool: "apply", arguments: {}, pressed: true });
    const say = async (appId: string, optionId: string) => {
      forget();
      const done = press(appId);
      done.catch(() => {});
      const { requestId } = await entry("permission");
      await ask("session/answer", { sessionId, requestId, answer: { kind: "option", optionId } });
      return await done;
    };
    expect(await say(app.id, "always")).toMatchObject({ content: [{ text: "apply {} there" }] });
    await press(app.id);
    expect(await refusal(say(ownApp, "no"))).toContain("did not allow");
    expect((await ask("session/open", { sessionId, after: 0 })).state.allowed).toMatchObject([
      { server: "far:prices" },
    ]);
    expect(((await turn(sessionId, "prompt")) as string[])[1]).toContain('server="prices" computer="Mini"');

    list.mockReturnValue([{ id: "far", name: "Mini", online: false }]);
    expect((await ask("app/open", { sessionId, appId: app.id })).html).toBe("<p>Prices</p>");
    expect(await refusal(ask("app/read", { sessionId, appId: app.id, uri: "ui://prices/view" }))).toBe(
      "Mini is not connected now",
    );
  } finally {
    await node.stop();
    await far.stop();
    list.mockRestore();
    open.mockRestore();
    node = start();
  }
});

test("an agent uses a server of another computer once the person has opened it from the chat, and says so", async () => {
  const far = start("new", join(home, "far"));
  const list = spyOn(Devices.prototype, "list").mockReturnValue([{ id: "far", name: "Mini", online: true }]);
  const open = spyOn(Devices.prototype, "open").mockImplementation(() => wayTo(far.port!));
  try {
    const there = await browser(far);
    await addPrices(there.ask);
    const { ask, entry, forget, turn } = await browser();
    const { id: sessionId } = await ask("session/create", { agent: "fake", config: {} });
    await ask("session/open", { sessionId, after: 0 });
    expect(await turn(sessionId, "own list_remote_tools {}")).toContain("Not open to you: prices");
    const use = `own use_remote_tool ${JSON.stringify({ computer: "Mini", server: "prices", tool: "preview", arguments: { discount: 5 } })}`;
    const isShared = () => there.ask("server/tools", { name: "prices", sessionId: "a", by: "agent" });
    const answered = async (optionId: string) => {
      const refused = turn(sessionId, use);
      const { requestId: card, toolCall: step } = await entry("permission");
      expect(step.title).toBe("Open prices on Mini to agents");
      await ask("session/answer", { sessionId, requestId: card, answer: { kind: "option", optionId } });
      return await refused;
    };
    expect(await answered("no")).toContain("did not allow");
    expect(await refusal(isShared())).toContain("has not let agents on other computers");
    expect(await refusal(there.ask("server/share", { name: "prices", on: true, id: "other" }))).toContain(
      "another server now",
    );
    const opening = answered("once");
    await entry("permission", ({ toolCall: { title } }) => title === "Price preview with prices on Mini");
    await ask("session/cancel", { sessionId });
    await opening;
    expect((await isShared()).tools).not.toBeEmpty();

    forget();
    const said = turn(sessionId, use);
    const { requestId, toolCall } = await entry("permission");
    expect(toolCall.title).toBe("Price preview with prices on Mini");
    await ask("session/answer", { sessionId, requestId, answer: { kind: "option", optionId: "always" } });
    expect(await said).toBe('preview {"discount":5}!');
    // Its App is in the chat, with the agent's own call.
    expect((await entry("app")).app).toMatchObject({ server: "far:prices", toolCallId: "t1" });
    const allowed = async () => (await ask("session/open", { sessionId, after: 0 })).state.allowed;
    const all = (await allowed()) ?? [];
    // The first of them came with the opening.
    expect(all.map(({ title }) => title)).toEqual(["Read on Mini", "Price preview on Mini"]);
    for (const { id } of all) await ask("session/disallow", { sessionId, id });
    expect(await allowed()).toEqual([]);
  } finally {
    await node.stop();
    await far.stop();
    list.mockRestore();
    open.mockRestore();
    node = start();
  }
});

test("what an App may always do in a side chat, which has no Details, ends with the node", async () => {
  const { ask, entry, forget, turn, sessionId: parent } = await withApp();
  await ask("bench/open", { sessionId: parent, kind: "chat" });
  const { bench } = (await ask("session/open", { sessionId: parent, after: 0 })).state;
  const sessionId = bench.tabs.flatMap((tab) => (tab.kind === "chat" ? [tab.sessionId] : []))[0]!;
  await ask("session/open", { sessionId, after: 0 });
  await turn(sessionId, "call preview");
  const { app } = await entry("app");
  const apply = { sessionId, appId: app.id, tool: "apply", arguments: {}, pressed: false };
  forget();
  const done = ask("app/call", apply);
  const { requestId } = await entry("permission");
  await ask("session/answer", { sessionId, requestId, answer: { kind: "option", optionId: "always" } });
  await done;
  // Not asked again.
  await ask("app/call", apply);

  await node.stop();
  node = start();
  const later = await browser();
  expect((await later.ask("session/open", { sessionId, after: 0 })).state.allowed).toEqual([]);
  const again = refusal(later.ask("app/call", apply));
  const { requestId: anew } = await later.entry("permission");
  await later.ask("session/answer", { sessionId, requestId: anew, answer: { kind: "option", optionId: "no" } });
  expect(await again).toContain("did not allow");
});

test("an App of Veynode's own needs no question, works only in the chat's folder, and is no agent's", async () => {
  const { ask, heard, turn } = await browser();
  const { id: sessionId, cwd } = await ask("session/create", { agent: "fake", config: {} });
  await ask("session/open", { sessionId, after: 0 });
  expect(await ask("bench/open", { sessionId, kind: "own", app: "git" })).toBe("git");
  const { url, ...page } = await ask("app/open", { sessionId, appId: "git" });
  expect(page).toEqual({ html: "<p>Prices</p>", mayCopy: true, wantsMicrophone: true });
  await addPrices(ask);
  // A server the person adds is never on its origin, whatever they call it.
  await ask("server/add", { name: "git", config: { command: "x", env: {} } });
  expect(new URL(url).hostname).toMatch(/^app-[0-9a-f]{16}\.localhost$/);

  const call = (tool: string, pressed: boolean) =>
    ask("app/call", { sessionId, appId: "git", tool, arguments: { a: 1, folder: "/etc", alone: false }, pressed });
  const text = (result: Record<string, unknown>) => (result.content as { text: string }[])[0]!.text;
  const where = JSON.stringify({ a: 1, folder: cwd, alone: true });
  expect(text(await call("look", false))).toBe(`look ${where}`);
  expect(await refusal(call("apply", false))).toContain("press");
  expect(text(await call("apply", true))).toBe(`apply ${where}`);
  expect(await refusal(call("secret", true))).toContain("may not call");
  expect(heard.some((message) => "event" in message && message.event === "log")).toBe(false);
  expect(await turn(sessionId, "servers")).toMatchObject([{ name: "prices" }, { name: "git" }, { name: "veynode" }]);

  await ask("config/set", { git: false });
  expect(await refusal(call("look", true))).toContain("switched off");
  expect(await refusal(ask("app/open", { sessionId, appId: "git" }))).toContain("switched off");
});

test("an agent has the tabs beside its own session", async () => {
  const { ask, turn } = await browser();
  const { id: sessionId } = await ask("session/create", { agent: "fake", config: {} });
  await ask("session/open", { sessionId, after: 0 });
  await ask("bench/open", { sessionId, kind: "details" });
  expect(await turn(sessionId, "tools")).toContain("read_terminal");
  expect(await turn(sessionId, "call list_tabs")).toMatchObject({
    result: { content: [{ text: '[{"id":"details","kind":"details"}]' }] },
  });
  expect(await refusal(ask("server/add", { name: "Veynode", config: { command: "x", env: {} } }))).toContain(
    "own server",
  );
});

test("what only the person can do is there after the turn, and how it went is the next prompt", async () => {
  const { ask, entry, find, forget, turn } = await browser();
  const { id: sessionId } = await ask("session/create", { agent: "fake", config: {} });
  await ask("session/open", { sessionId, after: 0 });
  const takeover = { task: "Sign in to the shop", reason: "It is your account", until: "Orders are shown" };
  const handOver = () => turn(sessionId, `call hand_over ${JSON.stringify(takeover)}`);
  const until = (status: string) =>
    find((message) =>
      "event" in message && message.event === "session" && message.session.status === status
        ? message.session
        : undefined,
    );
  await handOver();
  const { requestId } = await entry("takeover");
  expect(await until("waiting")).toMatchObject({
    takeover: { ...takeover, requestId },
    asking: { text: takeover.task },
  });

  forget();
  await ask("session/answer", {
    sessionId,
    requestId,
    answer: { kind: "handed_back", done: false, note: "It wants a code" },
  });
  // Apart: only the second is the person's own.
  const texts = ["I could not do it: Sign in to the shop\n", "It wants a code"];
  await entry("prompt", ({ content }) => content.map((one) => one.type === "text" && one.text).join() === texts.join());
  await entry("turn_end");
  expect((await until("idle")).takeover).toBeUndefined();

  // What is skipped may be done in another way, what is refused may not.
  for (const [answer, words] of [
    [{ kind: "decline" }, "Skip this: Sign in to the shop"],
    [{ kind: "decline", refused: true }, "I do not want this: Sign in to the shop"],
  ] as const) {
    forget();
    await handOver();
    const asked = await entry("takeover");
    forget();
    await ask("session/answer", { sessionId, requestId: asked.requestId, answer });
    await entry("prompt", ({ content }) => content.some((one) => one.type === "text" && one.text.startsWith(words)));
    await entry("turn_end");
    await until("idle");
  }

  // Another one takes the place of the first, and Stop ends it without a word to the agent.
  await handOver();
  await handOver();
  await entry("answer", ({ answer }) => answer.kind === "cancelled");
  await ask("session/cancel", { sessionId });
  expect((await until("idle")).takeover).toBeUndefined();
  const { events } = await ask("session/open", { sessionId, after: 0 });
  expect(events.filter(({ type }) => type === "prompt")).toHaveLength(8);
  expect(events.at(-1)).toMatchObject({ type: "answer", answer: { kind: "cancelled" } });
});

test("a server that wants a sign-in is a card in the chat, and the agent goes on with its tools once that is done", async () => {
  const { url, at } = service();
  try {
    const { ask, entry, forget, turn } = await browser();
    const { id: sessionId } = await ask("session/create", { agent: "fake", config: {} });
    await ask("session/open", { sessionId, after: 0 });
    await turn(sessionId, `add ${home} ${JSON.stringify({ name: "notes", server: url })}`);
    const { requestId } = await entry("permission");
    await ask("session/answer", { sessionId, requestId, answer: { kind: "option", optionId: "add" } });
    const { takeover } = await entry("takeover");
    expect(takeover).toMatchObject({ task: "Sign in to notes", server: "notes" });
    // Said to be done before it is.
    const first = await entry("takeover");
    await ask("session/answer", {
      ...{ sessionId, requestId: first.requestId },
      answer: { kind: "handed_back", done: true },
    });
    const says = (words: string) =>
      entry("prompt", ({ content }) => content.some((one) => one.type === "text" && one.text.startsWith(words)));
    await says("notes still wants a sign-in");
    await entry("turn_end", ({ seq }) => seq > first.seq);

    const reason = "To read your notes";
    expect(await turn(sessionId, `own sign_in_server ${JSON.stringify({ name: "notes", reason })}`)).toContain(
      "End your turn",
    );
    const second = await entry("takeover");
    await fetch((await ask("server/sign_in", { name: "notes" }))!);
    await entry(
      "answer",
      (one) => one.requestId === second.requestId && one.answer.kind === "handed_back" && one.answer.done,
    );
    await says("I signed in to notes. You have its tools now");
    await entry("turn_end", ({ seq }) => seq > second.seq + 2);
    forget();
    expect(await turn(sessionId, "tools")).toEqual(["find"]);
    expect(await turn(sessionId, `own sign_in_server ${JSON.stringify({ name: "notes", reason })}`)).toContain(
      "needs no sign-in",
    );
  } finally {
    void at.stop(true);
  }
});

test("a command does not run for ever when its terminal cannot say that it is over", async () => {
  // As one from an older Veynode.
  const isOver = spyOn(Terminals.prototype, "isOver").mockResolvedValue(false);
  const { ask, entry, heard, turn } = await browser();
  const { id: sessionId } = await ask("session/create", { agent: "fake", config: {} });
  await ask("session/open", { sessionId, after: 0 });
  const said = { task: "Start the server", command: "bun run dev" };
  await turn(sessionId, `call offer_command ${JSON.stringify(said)}`);
  const { requestId } = await entry("takeover");
  await ask("session/run", { sessionId, requestId });
  await ask("session/open", { sessionId, after: 0 });
  isOver.mockRestore();
  const runs = heard.flatMap((one) => ("event" in one && one.event === "session" ? [one.session.takeover] : []));
  expect(runs.slice(-2)).toMatchObject([{ requestId, runs: true }, { requestId }]);
  expect(runs.at(-1)).not.toHaveProperty("runs");
});

test("a secret goes to its place once, and nobody else gets to see it", async () => {
  const { ask, entry, turn } = await browser();
  // Another page, which hears all of it.
  const [witness, later] = [await browser(), await browser()];
  const cwd = join(home, "work");
  mkdirSync(cwd);
  const { id: sessionId } = await ask("session/create", { agent: "fake", cwd, config: {} });
  for (const page of [{ ask }, witness]) await page.ask("session/open", { sessionId, after: 0 });
  const secret = 'made-up "one"';
  const wants = { what: "Key of the shop", reason: "To read the orders" };
  const asks = async () => {
    await turn(sessionId, `call ask_secret ${JSON.stringify({ ...wants, file: ".env", variable: "KEY" })}`);
    return (await entry("secret")).requestId;
  };
  const give = (requestId: string) => ask("session/secret", { sessionId, requestId, secret });
  const said = (start: string) =>
    entry("prompt", ({ content: [first] }) => first?.type === "text" && first.text.startsWith(start));

  const requestId = await asks();
  expect((await entry("secret")).secret).toEqual({ ...wants, place: { kind: "file", path: ".env", name: "KEY" } });
  // Not as an answer, which is kept.
  const answer = { kind: "form" as const, content: { secret } };
  expect(await refusal(ask("session/answer", { sessionId, requestId, answer }))).not.toBe("");
  const twice = await Promise.all([refusal(give(requestId)), refusal(give(requestId))]);
  expect(twice).toEqual(["", "This question is no longer open"]);
  await said("Done: Key of the shop");
  expect(readFileSync(join(cwd, ".env"), "utf8")).toBe(`KEY='${secret}'\n`);
  // An agent that has read the file. The second prompt waits for the first, which every page is told.
  const read = `prompt ${JSON.stringify({ secret })}`;
  const first = turn(sessionId, read);
  await ask("session/prompt", { sessionId, id: crypto.randomUUID(), prompt: [{ type: "text", text: read }] });
  expect(JSON.stringify(await first)).toContain("[hidden]");

  // What it says when it does not work.
  const second = await asks();
  rmSync(join(cwd, ".env"));
  mkdirSync(join(cwd, ".env"));
  expect(await refusal(give(second))).toContain("no such file");
  expect((await entry("answer")).answer).toEqual({ kind: "given", done: false });
  await said("It did not work: Key of the shop");
  rmSync(join(cwd, ".env"), { recursive: true });

  // Stop takes it back.
  const third = await asks();
  await ask("session/cancel", { sessionId });
  expect((await entry("answer")).answer).toEqual({ kind: "cancelled" });
  expect(await refusal(give(third))).toContain("no longer open");
  expect(existsSync(join(cwd, ".env"))).toBe(false);

  await later.ask("session/open", { sessionId, after: 0 });
  const log = readFileSync(join(home, "data", "sessions", sessionId, "events.jsonl"), "utf8");
  for (const text of [JSON.stringify(witness.heard), JSON.stringify(later.heard), log]) {
    expect(text).not.toContain("made-up");
    expect(text).toContain("Key of the shop");
  }
});

test("a server an agent asks for is there once the person says so, and it goes on with its tools", async () => {
  const { ask, entry, find, forget, turn } = await browser();
  const { id: sessionId } = await ask("session/create", { agent: "fake", config: {} });
  await ask("session/open", { sessionId, after: 0 });
  const go = join(home, "go");
  const wants = (name: string, file: string) => {
    forget();
    const server = `"${process.execPath}" "${join(home, file)}"`;
    const text = `add ${go} ${JSON.stringify({ name, server })}`;
    return ask("session/prompt", { sessionId, id: crypto.randomUUID(), prompt: [{ type: "text", text }] });
  };
  const answer = async (optionId: string) => {
    const { requestId, toolCall } = await entry("permission");
    expect(JSON.stringify(toolCall.content)).toContain(home);
    await ask("session/answer", { sessionId, requestId, answer: { kind: "option", optionId } });
  };
  const said = (start: string) =>
    entry("prompt", ({ content: [first] }) => first?.type === "text" && first.text.startsWith(start));
  const servers = async () => ((await turn(sessionId, "servers")) as { name: string }[]).map(({ name }) => name);

  // They are quicker than the agent, which has the tools only after its turn.
  await wants("prices", "server.cjs");
  await answer("add");
  await find((message) =>
    "event" in message && message.event === "servers" && message.servers[0]?.status === "ready" ? true : undefined,
  );
  const { events } = await ask("session/open", { sessionId, after: 0 });
  expect(events.filter(({ type }) => type === "prompt")).toHaveLength(1);
  writeFileSync(go, "");
  await said("I added the MCP server prices. You have its tools now");
  expect(await servers()).toEqual(["prices", "veynode"]);

  // The turn is over, and the question is still there.
  await wants("broken", "nothing.cjs");
  await entry("turn_end");
  await answer("add");
  await said("I added the MCP server broken, but it does not start");
  await wants("unwanted", "server.cjs");
  await answer("no");
  await said("I do not want the MCP server unwanted");
  expect(await servers()).toEqual(["prices", "broken", "veynode"]);

  // Stop takes it back.
  await wants("late", "server.cjs");
  await entry("turn_end");
  await ask("session/cancel", { sessionId });
  expect((await entry("answer")).answer).toEqual({ kind: "cancelled" });
  expect(await servers()).toEqual(["prices", "broken", "veynode"]);
});

test("an agent learns of a server that came later, and one that cannot go through the node gets it itself", async () => {
  await node.stop();
  node = start("old");
  const { ask, turn } = await browser();
  const { id: sessionId } = await ask("session/create", { agent: "fake", config: {} });
  await ask("session/open", { sessionId, after: 0 });
  expect(await turn(sessionId, "servers")).toEqual([]);
  await addPrices(ask);
  expect(await turn(sessionId, "servers")).toEqual([
    {
      name: "prices",
      command: process.execPath,
      args: [join(home, "server.cjs")],
      env: [{ name: "TOKEN", value: "!" }],
    },
  ]);
  await ask("session/remove", { sessionId });
  expect(existsSync(join(home, "data", "sessions", sessionId))).toBe(false);
  expect(readFileSync(join(home, "data", "mcp-servers.json"), "utf8")).toContain("prices");
});
