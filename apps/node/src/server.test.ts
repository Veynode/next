import { afterEach, beforeEach, expect, jest, spyOn, test } from "bun:test";
import {
  ALWAYS_FOR_TASK,
  LOCKED,
  type Method,
  type NodeMessage,
  packFrame,
  type Params,
  readFrame,
  readLetter,
  writeLetter,
  readOutput,
  type Results,
  type SessionEntry,
  type SessionEvent,
} from "@veynode/protocol";
import {
  appendFileSync,
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { version } from "../package.json";
import { AgentKeeper } from "./acp/agent-keeper";
import { meetingPlace } from "./bench/host";
import type { AgentProgram } from "./acp/agents";
import { KnownAgents } from "./acp/known-agents";
import { Desktop } from "./bench/desktop";
import { WebPages } from "./bench/web/pages";
import { TerminalClient } from "./bench/terminal-client";
import { McpConfigStore } from "./mcp/config";
import { serve } from "./server";
import { SystemNotices } from "./server/system-notices";
import { Devices } from "./server/devices";
import { AccountStore } from "./store/account-store";
import { ConfigStore } from "./store/config";
import { FolderIconStore } from "./store/folder-icons";
import { ScheduledStore } from "./store/scheduled-store";
import { runningNode } from "./store/link-key";
import { PushStore } from "./store/push-store";
import { fileName, SessionStore } from "./store/session-store";

const ORIGIN = "http://127.0.0.1:5330";

/** An ACP agent in its own process, as the real ones are. What it does is in the prompt. */
const AGENT = `
import { agent, methods, ndJsonStream, RequestError } from ${JSON.stringify(import.meta.resolve("@agentclientprotocol/sdk"))};
import { appendFileSync, existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const PROMPTED = join(dirname(process.argv[1]), "prompted");
appendFileSync(join(dirname(process.argv[1]), "pids"), process.pid + "\\n");
const say = (client, sessionId, text) =>
  client.notify(methods.client.session.update, {
    sessionId,
    update: { sessionUpdate: "agent_message_chunk", content: { type: "text", text } },
  });
/** As Claude's adapter passes on what Claude Code says. */
const tasks = (client, sessionId, tasks) => client.notify("_claude/sdkMessage", { sessionId, message: { tasks } });
let cancelled = () => {};
/** What each session was asked, message by message, also after a restart. */
const SAID = join(dirname(process.argv[1]), "said.json");
const said = existsSync(SAID) ? JSON.parse(readFileSync(SAID, "utf8")) : {};
const remember = (sessionId, messages) => {
  said[sessionId] = messages;
  writeFileSync(SAID, JSON.stringify(said));
};
/** The number of the message a cursor is before. */
const before = (cursorId) => Number(cursorId.slice("before ".length));
/** What a running turn does with a prompt that is given to it. */
let steered;
let tells = false;
/** As Claude's adapter, after Claude Code itself has ended. */
let forgot = existsSync(join(dirname(process.argv[1]), "forgets"));
let model = "small";
/** None: it has no modes. */
let mode = process.argv[2] ?? "work";
let mayRead = [];
const options = () => [
  {
    id: "model",
    name: "Model",
    category: "model",
    type: "select",
    currentValue: model,
    options: ["small", "large"].map((value) => ({ value, name: value })),
  },
  ...(mode === "none" ? [] : [{
    id: "mode",
    name: "Mode",
    category: "mode",
    type: "select",
    currentValue: mode,
    options: ["work", "plan"].map((value) => ({ value, name: value })),
  }]),
];
agent({ name: "fake" })
  .onRequest(methods.agent.initialize, () => ({
    protocolVersion: 1,
    _meta: { steering: { supported: true } },
    agentCapabilities: { loadSession: true, sessionCapabilities: { resume: {}, additionalDirectories: {}, list: {} } },
  }))
  .onRequest(methods.agent.session.list, ({ params: { cursor } }) => {
    const past = (id, title, cwd = import.meta.dirname) => ({ sessionId: id, cwd, title, updatedAt: "2026-12-01T10:00:00Z" });
    return cursor
      ? { sessions: [past("p3", "Fix the footer")] }
      : { sessions: [past("p1", "Fix the header"), past("p2", "Lost", "/nowhere")], nextCursor: "2" };
  })
  .onRequest(methods.agent.session.load, async ({ params: { sessionId }, client }) => {
    // As Codex, while the process before has it open.
    if (sessionId === "s1" && existsSync(join(dirname(process.argv[1]), "in-use"))) throw new Error("in use");
    const text = (sessionUpdate, words) =>
      client.notify(methods.client.session.update, {
        sessionId,
        update: { sessionUpdate, content: { type: "text", text: words } },
      });
    // As the real ones: there is no place before the first message.
    for (const [i, blocks] of (said[sessionId] ?? []).entries()) {
      const messageId = "m" + i;
      if (i > 0)
        await client.notify(methods.client.session.update, {
          sessionId,
          update: {
            sessionUpdate: "cursor_update",
            cursorId: "before " + i,
            capabilities: { rewind: {}, fork: {} },
            anchor: { type: "user_message", position: "before", messageId },
          },
        });
      for (const words of blocks)
        await client.notify(methods.client.session.update, {
          sessionId,
          update: { sessionUpdate: "user_message_chunk", messageId, content: { type: "text", text: words } },
        });
    }
    if (said[sessionId]) return { configOptions: options() };
    appendFileSync(PROMPTED, "elsewhere\\n");
    await text("user_message_chunk", "Fix it");
    await text("agent_message_chunk", "Fixed with hunter2-secret");
    return { configOptions: options() };
  })
  .onRequest(methods.agent.session.new, async ({ params: { cwd, additionalDirectories }, client }) => {
    mayRead = additionalDirectories;
    remember("s1", []);
    // One that never gets ready.
    if (existsSync(join(cwd, "hang"))) await new Promise(() => {});
    if (existsSync(join(cwd, "notice"))) setTimeout(() => void say(client, "s1", "Before you start"), 20);
    return { sessionId: "s1", configOptions: options() };
  })
  .onRequest("session/fork", { parse: (params) => params }, ({ params: { sessionId, cursorId } }) => {
    if (existsSync(join(dirname(process.argv[1]), "no-forks"))) throw RequestError.methodNotFound("session/fork");
    mode = "work";
    remember("copy of " + sessionId, (said[sessionId] ?? []).slice(0, cursorId ? before(cursorId) : undefined));
    return { sessionId: "copy of " + sessionId, configOptions: options() };
  })
  .onRequest("session/rewind", { parse: (params) => params }, ({ params: { sessionId, cursorId } }) => {
    remember(sessionId, said[sessionId].slice(0, before(cursorId)));
    return {};
  })
  .onRequest(methods.agent.session.setConfigOption, ({ params: { configId, value } }) => {
    if (configId === "mode") mode = value;
    else model = value;
    return { configOptions: options() };
  })
  .onRequest(methods.agent.session.resume, () => {
    // As the real ones: without a prompt there is nothing to go on with.
    if (!existsSync(PROMPTED)) throw new Error("no such session");
    return {};
  })
  .onRequest("_session/async_task/stop", { parse: (params) => params }, async ({ params, client }) => {
    await tasks(client, params.sessionId, []);
    // As Claude Code: it says what came of a command in a turn of its own, which begins a little later.
    if (tells) setTimeout(async () => {
      const task = (update) => client.notify(methods.client.session.update, {
        sessionId: params.sessionId,
        update: { asyncTaskId: "own", ...update },
      });
      await task({ sessionUpdate: "async_task_spawned", taskType: "turn" });
      await say(client, params.sessionId, "All tests passed");
      await task({ sessionUpdate: "async_task_state_update", state: "completed" });
    }, 50);
    return { stopped: params.asyncTaskId === "t1" };
  })
  .onRequest("_session/steering", { parse: (params) => params }, ({ params: { prompt } }) => {
    if (!steered) return { outcome: "promptRequired" };
    steered(prompt[0].text);
    return { outcome: "injected" };
  })
  .onNotification(methods.agent.session.cancel, () => cancelled())
  .onRequest(methods.agent.session.prompt, async ({ params: { sessionId, prompt }, client }) => {
    const text = prompt[0].text;
    if (forgot) {
      rmSync(join(dirname(process.argv[1]), "forgets"), { force: true });
      throw new RequestError(-32002, "Resource not found");
    }
    const earlier = said[sessionId] ?? [];
    remember(sessionId, [...earlier, prompt.flatMap((block) => block.text ?? [])]);
    if (text === "forget") forgot = true;
    if (text === "hang") {
      const { pid } = Bun.spawn(["sleep", "60"], { stdio: ["ignore", "ignore", "ignore"] });
      appendFileSync(join(dirname(process.argv[1]), "pids"), pid + "\\n");
      await new Promise(() => {});
    }
    appendFileSync(PROMPTED, text + "\\n");
    // As Claude's adapter says it to a client with the capability.
    if (text === "limit" && readFileSync(PROMPTED, "utf8").split(text).length === 2)
      return { stopReason: "end_turn", _meta: { jetbrains: { air: { sessionFailure: {
        category: "limit", severity: "error", title: "Limit reached", resetsAt: "2026-12-24T10:00:00Z", actions: [],
      } } } } };
    if (text === "signed out" && readFileSync(PROMPTED, "utf8").split(text).length === 2)
      return { stopReason: "end_turn", _meta: { jetbrains: { air: { sessionFailure: {
        category: "access", severity: "error", title: "Not signed in",
      } } } } };
    // A model that does not answer the first time.
    if (text === "slow" && readFileSync(PROMPTED, "utf8").split(text).length === 2) {
      await new Promise((resolve) => (cancelled = resolve));
      return { stopReason: "cancelled" };
    }
    // As Claude Code sets itself something for later.
    if (text === "loop") {
      const tell = (update) => client.notify(methods.client.session.update, { sessionId, update });
      const _meta = { claudeCode: { toolName: "CronCreate" } };
      const rawInput = { cron: "*/5 * * * *", recurring: true };
      await tell({ sessionUpdate: "tool_call", toolCallId: "c", title: "CronCreate", rawInput, _meta });
      await tell({ sessionUpdate: "tool_call_update", toolCallId: "c", status: "completed" });
    }
    if (text === "crash") { console.error("out of memory"); process.exit(1); }
    if (text === "wait" || text === "go on") {
      await new Promise((resolve) => (cancelled = resolve));
      // As Claude Code after something in the background has ended.
      if (text === "go on") setTimeout(async () => {
        const task = (update) => client.notify(methods.client.session.update, {
          sessionId,
          update: { asyncTaskId: "own", ...update },
        });
        const isStopped = new Promise((resolve) => (cancelled = resolve));
        await task({ sessionUpdate: "async_task_spawned", taskType: "turn" });
        await client.request(methods.client.session.requestPermission, {
          sessionId,
          toolCall: { toolCallId: "t1", title: "ls" },
          options: [{ optionId: "yes", name: "Yes", kind: "allow_once" }],
        });
        await isStopped;
        await task({ sessionUpdate: "async_task_state_update", state: "stopped" });
      }, 20);
      return { stopReason: "cancelled" };
    }
    // It has not heard yet that it is to stop, or takes no notice.
    if (text === "wait and ask") {
      const isStopped = new Promise((resolve) => (cancelled = resolve));
      await say(client, sessionId, "Its answer: ");
      await isStopped;
      const { outcome } = await client.request(methods.client.session.requestPermission, {
        sessionId,
        toolCall: { toolCallId: "t1", title: "rm -rf dist" },
        options: [{ optionId: "yes", name: "Yes", kind: "allow_once" }],
      });
      await say(client, sessionId, outcome.optionId ?? outcome.outcome);
      return { stopReason: "cancelled" };
    }
    if (text === "tools" || text === "last tool") {
      const tell = (update) => client.notify(methods.client.session.update, { sessionId, update });
      await tell({ sessionUpdate: "available_commands_update", availableCommands: [{ name: "compact", description: "" }] });
      for (const toolCallId of ["a", "b"]) await tell({ sessionUpdate: "tool_call", toolCallId, title: toolCallId });
      const read = [];
      const both = new Promise((resolve) => {
        if (text === "tools") steered = (words) => read.push(words) === 2 && setTimeout(resolve);
        else resolve();
      });
      await tell({ sessionUpdate: "tool_call_update", toolCallId: "a", status: "completed" });
      await client.request(methods.client.session.requestPermission, {
        sessionId,
        toolCall: { toolCallId: "b", title: "b" },
        options: [{ optionId: "yes", name: "Yes", kind: "allow_once" }],
      });
      await tell({ sessionUpdate: "tool_call_update", toolCallId: "b", status: "completed" });
      await both;
      steered = undefined;
      await say(client, sessionId, "Read " + read.join(", "));
      return { stopReason: "end_turn" };
    }
    if (text === "usage")
      for (const size of [200, 1000])
        await client.notify(methods.client.session.update, {
          sessionId,
          update: { sessionUpdate: "usage_update", used: 30, size },
        });
    if (text === "tests") {
      tells = true;
      await tasks(client, sessionId, [{ task_id: "t1", task_type: "local_bash", description: "bun test" }]);
    }
    if (text === "background")
      await tasks(client, sessionId, [
        { task_id: "t1", task_type: "local_bash", description: "Dev server" },
        { task_id: "t2", task_type: "local_agent", description: "Look around" },
        { task_id: "t3", task_type: "local_bash", description: "Watcher", ambient: true },
      ]);
    if (text === "title")
      await client.notify(methods.client.session.update, {
        sessionId,
        update: { sessionUpdate: "session_info_update", title: "The agent's title" },
      });
    if (text === "said") await say(client, sessionId, "Before: " + earlier.map((blocks) => blocks.at(-1)).join(", "));
    else if (text === "who") await say(client, sessionId, [sessionId, model, mode].join(", "));
    else if (text === "begin") {
      // Only the call says of which kind it is, as Claude's adapter does it.
      const call = { toolCallId: "t2", title: "Approve plan" };
      await client.notify(methods.client.session.update, {
        sessionId,
        update: { sessionUpdate: "tool_call", ...call, kind: "switch_mode" },
      });
      const { outcome } = await client.request(methods.client.session.requestPermission, {
        sessionId,
        toolCall: call,
        options: [{ optionId: "yes", name: "Yes", kind: "allow_once" }],
      });
      await say(client, sessionId, outcome.outcome);
    }
    else if (text === "model") await say(client, sessionId, model);
    else if (text === "read") {
      const path = fileURLToPath(prompt[1].uri);
      const allowed = mayRead.some((folder) => path.startsWith(folder + "/"));
      await say(client, sessionId, allowed + ": " + readFileSync(path, "utf8"));
    }
    else if (text === "run the tests") {
      const { outcome } = await client.request(methods.client.session.requestPermission, {
        sessionId,
        toolCall: { toolCallId: "t1", title: "Tests", kind: "execute", rawInput: { command: "bun test" } },
        options: [
          { optionId: "ever", name: "Always", kind: "allow_always" },
          { optionId: "yes", name: "Yes", kind: "allow_once" },
          { optionId: "no", name: "No", kind: "reject_once" },
        ],
      });
      await say(client, sessionId, "Answer: " + outcome.optionId);
    }
    // As Claude Code asks for a tool of the server it has from Veynode.
    else if (text.startsWith("mcp__veynode__")) {
      const { outcome } = await client.request(methods.client.session.requestPermission, {
        sessionId,
        toolCall: {
          toolCallId: "t1",
          title: text,
          _meta: { claudeCode: { toolName: text, mcpServer: { name: "veynode", source: "dynamic" } } },
        },
        options: [
          { optionId: "yes", name: "Yes", kind: "allow_once" },
          { optionId: "no", name: "No", kind: "reject_once" },
        ],
      });
      await say(client, sessionId, "Answer: " + outcome.optionId);
    }
    else if (text === "ask") {
      const { outcome } = await client.request(methods.client.session.requestPermission, {
        sessionId,
        toolCall: { toolCallId: "t1", title: "rm -rf dist" },
        options: [{ optionId: "yes", name: "Yes", kind: "allow_once" }],
      });
      await say(client, sessionId, outcome.optionId ?? outcome.outcome);
    } else await say(client, sessionId, "You said " + prompt.map((block) => block.text).join(", "));
    return { stopReason: "end_turn" };
  })
  .connect(ndJsonStream(
    new WritableStream({ write: (chunk) => void process.stdout.write(chunk) }),
    Bun.stdin.stream(),
  ));
`;

/** Not /bin/sh: Linux has dash there, which edits no line, so nobody can see it at its prompt. */
const LINE_SHELL = "/bin/bash";
let home: string;
let program: AgentProgram;
let engineFile: string | undefined;
/** What was done about this computer's sleep. */
let sleep: ("held off" | "let go")[];
/** The agents run beside the node, as in the real one. Else they end with it, which takes a process less. */
let isKept: boolean;
let agents: KnownAgents;
let node: ReturnType<typeof serve>;
const sockets: WebSocket[] = [];

const start = (port = 0, key = "", onStop?: () => void) =>
  serve({
    port,
    key,
    ...(onStop && { onStop }),
    origins: [ORIGIN],
    agents: (agents = new KnownAgents([program, { ...program, id: "other", name: "Other" }], join(home, "data"))),
    store: new SessionStore(join(home, "data")),
    folderIcons: new FolderIconStore(join(home, "data")),
    scheduled: new ScheduledStore(join(home, "data")),
    pushes: new PushStore(join(home, "data")),
    mcpServers: new McpConfigStore(join(home, "data")),
    ownPrograms: { git: ["not-started"] },
    terminals: new TerminalClient(join(home, "data"), [
      process.execPath,
      join(import.meta.dir, "main.ts"),
      "terminals",
    ]),
    ...(isKept && {
      keeper: new AgentKeeper(join(home, "data"), [process.execPath, join(import.meta.dir, "main.ts"), "agents"]),
    }),
    desktop: new Desktop(join(home, "data"), () => engineFile),
    web: new WebPages({ home: join(home, "data"), own: join(home, "electron"), program: "", page: "" }),
    holdOffSleep: () => {
      sleep.push("held off");
      return () => void sleep.push("let go");
    },
    account: new AccountStore(join(home, "data")),
    gateway: "http://127.0.0.1:1",
    passing: [],
    config: new ConfigStore(join(home, "data")),
    peers: { port: 0 },
  });

beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), "veynode-node-"));
  const script = join(home, "agent.ts");
  writeFileSync(script, AGENT);
  program = { id: "fake", name: "Fake", command: () => [process.execPath, script], signIn: "" };
  sleep = [];
  isKept = false;
  node = start();
});

afterEach(async () => {
  for (const socket of sockets.splice(0)) socket.close();
  await node.stop();
  rmSync(home, { recursive: true, force: true });
});

/** A browser: it asks, and it can wait for what the node sends. */
/** The page gives each prompt an id. Here only those have one of their own that are sent twice. */
type Asked<M extends Method> = M extends "session/prompt" ? Omit<Params<M>, "id"> & { id?: string } : Params<M>;

async function browser() {
  const socket = new WebSocket(`ws://127.0.0.1:${node.port}/link`, {
    headers: { origin: ORIGIN },
  } as unknown as string[]);
  sockets.push(socket);
  socket.binaryType = "arraybuffer";
  const messages: NodeMessage[] = [];
  const printed = new Map<number, string>();
  const waiting: (() => void)[] = [];
  const more = () => new Promise<void>((resolve) => void waiting.push(resolve));
  /** Begun here and not opened yet, and the requests that open them. */
  const begun = new Set<string>();
  const opening = new Map<number, string>();
  socket.onmessage = ({ data }) => {
    if (typeof data === "string") {
      const message = JSON.parse(data) as NodeMessage;
      messages.push(message);
      const sessionId = "id" in message ? opening.get(message.id) : undefined;
      // The agent may have answered before the session was opened: then that is in the reply, and no event follows.
      if (sessionId && "result" in message) {
        const { events: entries } = message.result as Results["session/open"];
        messages.push({ event: "log", sessionId, entries: entries.slice(1) });
      }
    } else {
      const { channel, payload } = readFrame(new Uint8Array(data as ArrayBuffer));
      printed.set(channel, (printed.get(channel) ?? "") + new TextDecoder().decode(readOutput(payload).bytes));
    }
    for (const go of waiting.splice(0)) go();
  };
  async function until<T>(find: (message: NodeMessage) => T | undefined): Promise<T> {
    for (let at = 0; ; at++) {
      while (at >= messages.length) await more();
      const found = find(messages[at]!);
      if (found !== undefined) return found;
    }
  }
  let last = 0;
  async function ask<M extends Method>(method: M, asked: Asked<M>): Promise<Results[M]> {
    const id = ++last;
    const params = method === "session/prompt" ? { id: crypto.randomUUID(), ...asked } : asked;
    const { sessionId } = asked as { sessionId?: string };
    if (method === "session/open" && sessionId && begun.delete(sessionId)) opening.set(id, sessionId);
    socket.send(JSON.stringify({ id, method, params }));
    const reply = await until((m) => ("id" in m && m.id === id ? m : undefined));
    if ("error" in reply) throw new Error(reply.error);
    return reply.result as Results[M];
  }
  const entry = <T extends SessionEntry["type"]>(type: T, nth = 1) => {
    let seen = 0;
    return until((m) =>
      "event" in m && m.event === "log"
        ? (m.entries.find((one) => one.type === type && ++seen === nth) as
            | Extract<SessionEntry, { type: T }>
            | undefined)
        : undefined,
    );
  };
  /** A new session, with its first prompt. */
  async function begin(words: string): Promise<string> {
    const { id } = await ask("session/create", { agent: "fake", cwd: home, config: {} });
    await ask("session/prompt", { sessionId: id, prompt: text(words) });
    begun.add(id);
    return id;
  }
  const type = (channel: number, words: string) =>
    void socket.send(packFrame(channel, new TextEncoder().encode(words)));
  const prints = async (channel: number, words: string) => {
    while (!printed.get(channel)?.includes(words)) await more();
  };
  const hello = await until((m) => ("event" in m && m.event === "hello" ? m : undefined));
  return { ask, begin, entry, until, heard: messages, hello, type, prints, close: () => socket.close() };
}

const prompted = () => {
  const file = join(home, "prompted");
  return existsSync(file) ? readFileSync(file, "utf8").trim().split("\n") : [];
};
/** The agent's processes, whether they still run or not. */
const pids = () => readFileSync(join(home, "pids"), "utf8").trim().split("\n").map(Number);
/** Not one that has ended and that Bun has not heard of: see `ended` of programs.ts. */
const runs = (pid: number) => /^[^Z]/.test(Bun.spawnSync(["ps", "-o", "stat=", "-p", `${pid}`]).stdout.toString());
/** Waits for what no message tells. */
async function eventually(holds: () => boolean): Promise<void> {
  while (!holds()) await Bun.sleep(20);
}
/** The agent has written to its file. That is there a moment before what is in it. */
const written = (name: string) =>
  eventually(() => existsSync(join(home, name)) && readFileSync(join(home, name), "utf8") !== "");
/** Starts the node again. A turn that this cuts off does not go on by itself, as if it had done so already. */
async function restartWith(sessionId: string, more: object = {}): Promise<void> {
  await node.stop();
  const file = join(home, "data", "sessions", sessionId, "session.json");
  writeFileSync(file, JSON.stringify({ ...JSON.parse(readFileSync(file, "utf8")), cut: "went on", ...more }));
  node = start();
}
/** As if `asker` had given the work of this chat, and it was not told yet how it went. */
const restartFor = (asker: string, sessionId: string) => restartWith(sessionId, { askers: [asker] });
/** What other chats wrote to this one, once there are so many letters. */
async function lettersTo({ ask }: Awaited<ReturnType<typeof browser>>, sessionId: string, many: number) {
  for (;;) {
    const { events, state } = await ask("session/open", { sessionId, after: 0 });
    const blocks = [
      ...events.flatMap((e) => (e.type === "prompt" ? e.content : [])),
      ...state.queue.flatMap((one) => one.content),
    ];
    const letters = blocks.flatMap((block) => (block.type === "text" ? (readLetter(block.text) ?? []) : []));
    if (letters.length >= many) return letters;
    await Bun.sleep(20);
  }
}
/** Starts the node again, with an agent that has no modes. */
async function withoutModes(): Promise<void> {
  const { command } = program;
  program = { ...program, command: () => [...command(), "none"] };
  await node.stop();
  node = start();
}
const text = (words: string) => [{ type: "text" as const, text: words }];
const kinds = (entries: SessionEntry[]) => entries.map(({ type }) => type);

test("a page that is not ours cannot connect", async () => {
  const from = (origin?: string) =>
    fetch(`http://127.0.0.1:${node.port}/link`, origin ? { headers: { origin } } : {}).then(({ status }) => status);
  expect(await from("https://example.com")).toBe(403);
  expect(await from()).toBe(403);
  expect(await from(ORIGIN)).toBe(426);
});

test("without the key a page hears nothing, and nothing it says is done", async () => {
  await node.stop();
  node = start(0, "secret");
  const connect = (path: string) =>
    new Promise<string>((resolve) => {
      const socket = new WebSocket(`ws://127.0.0.1:${node.port}${path}`, {
        headers: { origin: ORIGIN },
      } as unknown as string[]);
      sockets.push(socket);
      socket.onopen = () => socket.send(JSON.stringify({ id: 1, method: "config/set", params: { name: "Mine now" } }));
      socket.onmessage = ({ data }) => resolve((JSON.parse(String(data)) as { event: string }).event);
      socket.onclose = ({ code }) => resolve(String(code));
    });
  for (const path of ["/link", "/link?key=wrong", "/link?key=", "/link?computer=x"])
    expect(await connect(path)).toBe(String(LOCKED));
  expect(new ConfigStore(join(home, "data")).get().name).toBeUndefined();
  expect(await connect("/link?key=secret")).toBe("hello");
  // The second `vn` knows its own by that, and is told nothing by another's.
  expect(await runningNode(node.port!, ORIGIN, "secret")).toEqual({ version, pid: process.pid });
  expect(await runningNode(node.port!, ORIGIN, "of another account")).toBeUndefined();
});

test("only who has the key tells it to end, and no page of another site", async () => {
  await node.stop();
  const { promise: told, resolve } = Promise.withResolvers<string>();
  let by = "nobody";
  node = start(0, "secret", () => resolve(by));
  const tell = async (key: string, origin: string) =>
    (await fetch(`http://127.0.0.1:${node.port}/link?key=${key}`, { method: "POST", headers: { origin } })).status;
  expect(await tell("of another account", ORIGIN)).toBe(403);
  expect(await tell("secret", "https://example.com")).toBe(403);
  by = "its own";
  expect(await tell("secret", ORIGIN)).toBe(204);
  expect(await told).toBe("its own");
});

test("a prompt is answered, and the log has both", async () => {
  const { ask, begin, entry } = await browser();
  const sessionId = await begin("hello");
  await ask("session/open", { sessionId, after: 0 });
  await entry("turn_end");
  const { events } = await ask("session/open", { sessionId, after: 0 });
  expect(kinds(events)).toEqual(["prompt", "update", "turn_end"]);
  expect(events.map(({ seq }) => seq)).toEqual([1, 2, 3]);
  expect((await ask("session/open", { sessionId, after: 2 })).events).toHaveLength(1);
});

test("no message is packed: Safari ends the connection after one", async () => {
  await browser();
  expect(sockets[0]!.extensions).toBe("");
});

test("every request is answered, however much is asked for at once", async () => {
  const { ask, begin, entry } = await browser();
  const sessionId = await begin("a".repeat(1_000_000));
  await ask("session/open", { sessionId, after: 0 });
  await entry("turn_end");
  const answers = await Promise.all(Array.from({ length: 40 }, () => ask("session/open", { sessionId, after: 0 })));
  expect(answers.every(({ events }) => events.length === 3)).toBe(true);
});

/** A prompt with a file in it. */
const withFile = (words: string, name: string, says: string) => [
  ...text(words),
  { type: "file" as const, name, mimeType: "text/plain", data: Buffer.from(says).toString("base64") },
];
const kept = () => readdirSync(join(home, "data", "files"), { recursive: true }).map(String);

test("a file is kept for the agent to read, and the log only says where it is", async () => {
  const { ask, entry } = await browser();
  const { id: sessionId } = await ask("session/create", { agent: "fake", cwd: home, config: {} });
  await ask("session/open", { sessionId, after: 0 });
  await ask("session/prompt", { sessionId, prompt: withFile("read", "../价格 2027.txt", "Pro: 48") });
  const { content } = await entry("prompt");
  expect(content[1]).toMatchObject({
    type: "resource_link",
    name: "../价格 2027.txt",
    size: 7,
    mimeType: "text/plain",
  });
  expect(content[1]).not.toHaveProperty("data");
  expect((await entry("update")).update).toMatchObject({ content: { text: "true: Pro: 48" } });
  expect(kept().some((path) => path.startsWith(sessionId) && path.endsWith("..-价格 2027.txt"))).toBe(true);
  await ask("session/remove", { sessionId });
  expect(kept()).toEqual([]);
});

test("a file that was sent is read only in its own chat, also while its prompt waits", async () => {
  const { ask, until } = await browser();
  const cwd = join(home, "work");
  mkdirSync(cwd);
  const create = async () => (await ask("session/create", { agent: "fake", cwd, config: {} })).id;
  const sessionId = await create();
  await ask("session/open", { sessionId, after: 0 });
  await ask("session/prompt", { sessionId, prompt: text("wait") });
  await ask("session/prompt", { sessionId, prompt: withFile("read", "a.mov", "a") });
  const [waiting] = await until((m) =>
    "event" in m && m.event === "state" && m.state.queue?.length ? m.state.queue : undefined,
  );
  const link = waiting?.content[1];
  if (link?.type !== "resource_link") throw new Error("It is no file");
  const path = fileURLToPath(link.uri);
  expect(await ask("file/read", { sessionId, path })).toMatchObject({ kind: "media", bytes: 1 });
  const other = await create();
  await expect(ask("file/read", { sessionId: other, path })).rejects.toThrow("outside the chat's folder");
  await ask("session/cancel", { sessionId });
});

test("a waiting prompt is taken back as it was sent, with its file and its picture", async () => {
  const { ask, begin, until } = await browser();
  const sessionId = await begin("wait");
  await ask("session/open", { sessionId, after: 0 });
  const picture = { type: "image" as const, mimeType: "image/png", data: "A".repeat(20_000) };
  const prompt = [...withFile("read", "a.txt", "a"), picture];
  await ask("session/prompt", { sessionId, prompt });
  const { id: promptId, content } = await until((m) =>
    "event" in m && m.event === "state" ? m.state.queue?.[0] : undefined,
  );
  expect(content[2]).toMatchObject({ type: "image", data: "" });
  expect(kept().some((path) => path.endsWith("a.txt"))).toBe(true);
  expect(await ask("session/unqueue", { sessionId, promptId })).toEqual(prompt);
  expect(kept()).toEqual([sessionId]);
  expect(await ask("session/unqueue", { sessionId, promptId })).toBeNull();
  // The connection went before the answer.
  expect(await ask("session/unqueue", { sessionId, promptId, again: true })).toEqual(prompt);
  await ask("session/cancel", { sessionId });
});

test("a prompt that is sent again after a lost connection is there once", async () => {
  const { ask, begin } = await browser();
  const sessionId = await begin("wait");
  for (const id of ["1", "1", "2", "1"]) await ask("session/prompt", { sessionId, prompt: text(id), id });
  const { state } = await ask("session/open", { sessionId, after: 0 });
  expect(state.queue.map(({ content }) => content)).toEqual([text("1"), text("2")]);
  await ask("session/cancel", { sessionId });
});

test("also when the node was started again before", async () => {
  const { ask, entry } = await browser();
  const { id: sessionId } = await ask("session/create", { agent: "fake", cwd: home, config: {} });
  await ask("session/open", { sessionId, after: 0 });
  await ask("session/prompt", { sessionId, prompt: text("hi"), id: "1", first: true });
  await entry("turn_end");
  await node.stop();
  node = start();
  const again = await browser();
  await again.ask("session/prompt", { sessionId, prompt: text("hi"), id: "1", first: true });
  const { events } = await again.ask("session/open", { sessionId, after: 0 });
  expect(events.filter(({ type }) => type === "prompt")).toHaveLength(1);
});

test("what waits for the agent is still there when the node was started again, and goes when they say so", async () => {
  const { ask, begin } = await browser();
  const sessionId = await begin("wait");
  for (const id of ["1", "2"]) await ask("session/prompt", { sessionId, prompt: text(id), id });
  await node.stop();
  node = start();
  const again = await browser();
  await again.ask("session/prompt", { sessionId, prompt: text("2"), id: "2" });
  const { state } = await again.ask("session/open", { sessionId, after: 0 });
  expect(state.queue.map(({ content }) => content)).toEqual([text("1"), text("2")]);
  // As "Send now" does it.
  await again.ask("session/cancel", { sessionId });
  expect(await again.entry("update")).toMatchObject({ update: { content: { text: "You said 1, 2" } } });
  await again.entry("turn_end");
  await node.stop();
  node = start();
  const later = await browser();
  expect((await later.ask("session/open", { sessionId, after: 0 })).state.queue).toEqual([]);
});

test("a prompt for later waits with its file, also when the node was started again, and goes at its time", async () => {
  const { ask, begin, entry } = await browser();
  const sessionId = await begin("hello");
  await ask("session/open", { sessionId, after: 0 });
  await entry("turn_end");
  const later = { sessionId, at: Date.now() + 3_600_000 };
  await ask("session/send_later", { ...later, id: "1", prompt: withFile("read", "a.txt", "a") });
  await ask("session/send_later", { ...later, id: "2", prompt: text("two") });
  await node.stop();
  node = start();
  const again = await browser();
  // It arrived before, and the answer did not.
  await again.ask("session/send_later", { ...later, id: "2", prompt: text("two") });
  const { state } = await again.ask("session/open", { sessionId, after: 0 });
  expect(state.later).toMatchObject([{ id: "1", at: later.at }, { id: "2" }]);
  expect(await again.ask("session/unqueue", { sessionId, promptId: "1" })).toEqual(withFile("read", "a.txt", "a"));
  await again.ask("session/send_later", { sessionId, at: Date.now(), id: "3", prompt: text("three") });
  expect(await again.entry("prompt")).toMatchObject({ content: text("three") });
  await again.entry("turn_end");
  expect((await again.ask("session/open", { sessionId, after: 0 })).state.later).toMatchObject([{ id: "2" }]);
});

test("a first prompt that is sent again does not get into the chat another page is about to start", async () => {
  const params = { agent: "fake", cwd: home, config: {} };
  const phone = await browser();
  const { id: sessionId } = await phone.ask("session/create", params);
  phone.close();
  const mac = await browser();
  // The node hears of a connection that went a moment later.
  let onMac = "";
  while (onMac !== sessionId) onMac = (await mac.ask("session/create", params)).id;
  const again = { sessionId, prompt: text("from the phone"), id: "1", first: true as const };
  await expect((await browser()).ask("session/prompt", again)).rejects.toThrow("somewhere else");
  await mac.ask("session/prompt", { ...again, prompt: text("from the mac"), id: "2" });
});

test("a file that is sent by its path stays where it is, also when the prompt is taken back", async () => {
  const { ask, begin, until } = await browser();
  const sessionId = await begin("wait");
  await ask("session/open", { sessionId, after: 0 });
  const path = join(home, "own.txt");
  writeFileSync(path, "mine");
  const inPlace = (at: string) => [...text("read"), { type: "path" as const, path: at }];
  await expect(ask("session/prompt", { sessionId, prompt: inPlace("gone.txt") })).rejects.toThrow("not there");
  await ask("session/prompt", { sessionId, prompt: inPlace(path) });
  const waiting = await until((m) =>
    "event" in m && m.event === "state" && m.state.queue?.length ? m.state.queue[0]! : undefined,
  );
  expect(waiting.content[1]).toEqual({
    type: "resource_link",
    uri: pathToFileURL(path).href,
    name: "own.txt",
    size: 4,
  });
  expect(await ask("session/unqueue", { sessionId, promptId: waiting.id })).toEqual(inPlace(path));
  expect(readFileSync(path, "utf8")).toBe("mine");
  await ask("session/cancel", { sessionId });
});

test("a file's name cannot lead out of its folder, and is not too long for a disk", () => {
  expect(["../../.zshrc", "a\\b/c.txt", "..", ""].map(fileName)).toEqual(["..-..-.zshrc", "a-b-c.txt", "file", "file"]);
  const long = fileName(`${"价".repeat(300)}.xlsx`);
  expect(long.endsWith("价.xlsx")).toBe(true);
  expect(Buffer.byteLength(long)).toBeLessThanOrEqual(200);
});

test("a permission request waits for its answer", async () => {
  const { ask, begin, entry, until } = await browser();
  const sessionId = await begin("ask");
  await ask("session/open", { sessionId, after: 0 });
  await until((m) => ("event" in m && m.event === "session" && m.session.status === "waiting" ? true : undefined));
  const { events } = await ask("session/open", { sessionId, after: 0 });
  const request = events.find((e) => e.type === "permission");
  if (request?.type !== "permission") throw new Error("It did not ask");
  // In the list too, until it is answered.
  const listed = async () => (await browser()).hello.sessions.find(({ id }) => id === sessionId)?.asking;
  expect(await listed()).toMatchObject({ requestId: request.requestId, text: "rm -rf dist" });
  const answer = { sessionId, requestId: request.requestId, answer: { kind: "option" as const, optionId: "yes" } };
  await ask("session/answer", answer);
  expect(await entry("update")).toMatchObject({ update: { content: { text: "yes" } } });
  await expect(ask("session/answer", answer)).rejects.toThrow("no longer open");
  expect(await listed()).toBeUndefined();
});

test("an agent may do everything while the person has chosen that, but not in a side chat", async () => {
  const { command } = program;
  program = { ...program, command: () => [...command(), "work"], bypassIn: "work" };
  await node.stop();
  node = start();
  const { ask, entry, until } = await browser();
  const { id: sessionId } = await ask("session/create", {
    agent: "fake",
    cwd: home,
    config: { mode: "bypassPermissions" },
  });
  await ask("session/open", { sessionId, after: 0 });
  await ask("session/prompt", { sessionId, prompt: text("ask") });
  await entry("turn_end");
  await ask("session/prompt", { sessionId, prompt: text("who") });
  await entry("turn_end", 2);
  const { events, state } = await ask("session/open", { sessionId, after: 0 });
  expect(kinds(events)).not.toContain("permission");
  const said = events.flatMap((one) => (one.type === "update" && "content" in one.update ? [one.update.content] : []));
  // The agent only knows its own modes.
  expect(said).toMatchObject([{ text: "yes" }, { text: "s1, small, work" }]);
  expect(state.config.find(({ id }) => id === "mode")).toMatchObject({ currentValue: "bypassPermissions" });

  const asks = (id: string) =>
    until((m) =>
      "event" in m && m.event === "session" && m.session.id === id && m.session.status === "waiting" ? true : undefined,
    );
  await ask("bench/open", { sessionId, kind: "chat" });
  const [tab] = (await ask("session/open", { sessionId, after: 0 })).state.bench.tabs;
  if (tab?.kind !== "chat") throw new Error("There is no side chat");
  await ask("session/prompt", { sessionId: tab.sessionId, prompt: text("ask") });
  await asks(tab.sessionId);

  // Also when it is the mode the agent is in all the time.
  await ask("session/configure", { sessionId, configId: "mode", value: "work" });
  await ask("session/prompt", { sessionId, prompt: text("ask") });
  await asks(sessionId);
});

test("what an agent asks in a mode of its own for no questions is a yes too, but not how to begin after a plan", async () => {
  const { command } = program;
  program = { ...program, command: () => [...command(), "bypassPermissions"] };
  await node.stop();
  node = start();
  const { ask, entry } = await browser();
  const { id: sessionId } = await ask("session/create", { agent: "fake", cwd: home, config: {} });
  await ask("session/open", { sessionId, after: 0 });
  await ask("session/prompt", { sessionId, prompt: text("ask") });
  await entry("turn_end");
  const { events } = await ask("session/open", { sessionId, after: 0 });
  expect(kinds(events)).not.toContain("permission");
  await ask("session/prompt", { sessionId, prompt: text("begin") });
  await entry("permission");
});

test("nothing is allowed any more in a turn that the person has stopped, also where they had chosen everything", async () => {
  const { command } = program;
  program = { ...program, command: () => [...command(), "work"], bypassIn: "work" };
  await node.stop();
  node = start();
  const { ask, entry } = await browser();
  const config = { mode: "bypassPermissions" };
  const { id: sessionId } = await ask("session/create", { agent: "fake", cwd: home, config });
  await ask("session/open", { sessionId, after: 0 });
  await ask("session/prompt", { sessionId, prompt: text("wait and ask") });
  await entry("update");
  await ask("session/cancel", { sessionId });
  await entry("turn_end");
  const { events } = await ask("session/open", { sessionId, after: 0 });
  expect(kinds(events)).not.toContain("permission");
  const said = events.flatMap((one) => (one.type === "update" && "content" in one.update ? [one.update.content] : []));
  expect(said).toMatchObject([{ text: "Its answer: cancelled" }]);
});

test("a scheduled run is a chat of its own that asks, and what is allowed for its task is not asked again", async () => {
  await withoutModes();
  const { ask, until } = await browser();
  const task = {
    ...{ name: "Tests", text: "run the tests", agent: "fake", cwd: home, zone: "UTC", changes: "ask" as const },
    when: { kind: "daily" as const, days: [1], time: "09:00" },
  };
  const id = await ask("scheduled/set", { task });
  await ask("scheduled/run", { id });
  const { asking, ...chat } = await until((m) =>
    "event" in m && m.event === "session" && m.session.status === "waiting" ? m.session : undefined,
  );
  expect(chat).toMatchObject({ run: { task: id }, title: "Tests" });
  expect(asking).toMatchObject({ text: "bun test", command: { allow: "yes", reject: "no", always: ALWAYS_FOR_TASK } });
  await expect(ask("scheduled/run", { id })).rejects.toThrow("running already");
  const answer = { kind: "option" as const, optionId: ALWAYS_FOR_TASK };
  await ask("session/answer", { sessionId: chat.id, requestId: asking!.requestId, answer });
  const isOver = (runs: number) =>
    until((m) => {
      const one = "event" in m && m.event === "scheduled" ? m.scheduled[0] : undefined;
      return one?.runs.length === runs && one.runs[0]?.state !== "running" ? one : undefined;
    });
  expect((await isOver(1)).runs[0]).toMatchObject({ state: "done", said: "Answer: yes" });
  await ask("scheduled/run", { id });
  const { runs, allowed } = await isOver(2);
  expect([runs[0]?.said, allowed.map(({ text }) => text)]).toEqual(["Answer: yes", ["bun test"]]);

  // Not one that only reads, whatever was allowed before: this agent has no mode for that.
  await ask("scheduled/set", { id, task: { ...task, changes: "never" } });
  await ask("scheduled/run", { id });
  expect((await isOver(3)).runs[0]).toMatchObject({ state: "failed" });

  // The person goes on with one: it stays when its task goes.
  await ask("session/prompt", { sessionId: chat.id, prompt: text("Hello") });
  await ask("scheduled/remove", { id });
  const after = (await browser()).hello;
  expect(after.sessions.map((one) => [one.id, one.run])).toEqual([[chat.id, undefined]]);
  expect(after.scheduled).toEqual([]);
});

test("a scheduled run that may only read cannot ask the person to delete chats", async () => {
  const { ask, until } = await browser();
  const when = { kind: "daily" as const, days: [1], time: "09:00" };
  const changes = "never" as const;
  const said = async (tool: string) => {
    const task = { name: tool, text: `mcp__veynode__${tool}`, agent: "fake", cwd: home, zone: "UTC", changes, when };
    const id = await ask("scheduled/set", { task });
    await ask("scheduled/run", { id });
    const run = await until((m) => {
      const one = "event" in m && m.event === "scheduled" ? m.scheduled.find((task) => task.id === id) : undefined;
      return one?.runs[0] && one.runs[0].state !== "running" ? one.runs[0] : undefined;
    });
    return run.said;
  };
  expect(await said("delete_chats")).toBe("Answer: no");
  expect(await said("hand_over")).toBe("Answer: yes");
});

test("a run that leaves a command running is over after a while, and the next one can begin", async () => {
  await withoutModes();
  const { ask, until } = await browser();
  const when = { kind: "daily" as const, days: [1], time: "09:00" };
  const task = { name: "Tests", text: "tests", agent: "fake", cwd: home, zone: "UTC", changes: "ask" as const, when };
  const id = await ask("scheduled/set", { task });
  jest.useFakeTimers();
  try {
    await ask("scheduled/run", { id });
    const { id: sessionId } = await until((m) =>
      "event" in m && m.event === "session" && m.session.run ? m.session : undefined,
    );
    const view = () => ask("session/open", { sessionId, after: 0 });
    for (let now = await view(); !now.state.tasks?.length || !kinds(now.events).includes("turn_end");)
      now = await view();
    await expect(ask("scheduled/run", { id })).rejects.toThrow("running already");
    jest.advanceTimersByTime(60_000);
  } finally {
    jest.useRealTimers();
  }
  const run = await until((m) =>
    "event" in m && m.event === "scheduled" && m.scheduled[0]?.runs[0]?.state !== "running"
      ? m.scheduled[0]?.runs[0]
      : undefined,
  );
  expect(run).toMatchObject({ state: "done", said: expect.stringMatching(/^You said tests/) });
});

test("a run whose chat is deleted is over, and the next one can begin", async () => {
  await withoutModes();
  const { ask, until } = await browser();
  const when = { kind: "daily" as const, days: [1], time: "09:00" };
  const task = { name: "Wait", text: "wait", agent: "fake", cwd: home, zone: "UTC", changes: "ask" as const, when };
  const id = await ask("scheduled/set", { task });
  await ask("scheduled/run", { id });
  const { id: sessionId } = await until((m) =>
    "event" in m && m.event === "session" && m.session.run ? m.session : undefined,
  );
  await written("prompted");
  await ask("session/remove", { sessionId });
  expect((await browser()).hello.scheduled).toMatchObject([
    { id, runs: [{ state: "stopped", said: "Its chat was deleted" }] },
  ]);
  await ask("scheduled/run", { id });
  expect((await browser()).hello.scheduled).toMatchObject([{ id, runs: [{ state: "running" }, { state: "stopped" }] }]);
});

test("a run that the end of the node broke off has failed, and its task is still there", async () => {
  await withoutModes();
  const before = await browser();
  const when = { kind: "hourly" as const, minute: 0 };
  const task = { name: "Wait", text: "wait", agent: "fake", cwd: home, zone: "UTC", changes: "ask" as const, when };
  const id = await before.ask("scheduled/set", { task });
  await before.ask("scheduled/run", { id });
  await written("prompted");
  const [now] = (await browser()).hello.scheduled;
  await restartWith(now!.runs[0]!.sessionId!);
  const { scheduled } = (await browser()).hello;
  expect(scheduled).toMatchObject([{ id, name: "Wait", runs: [{ state: "failed" }] }]);
});

/** A session that runs two tools and asks about the second, with prompts that were written meanwhile. */
async function whileToolsRun(first: string, ...written: string[]) {
  const page = await browser();
  const sessionId = await page.begin(first);
  await page.ask("session/open", { sessionId, after: 0 });
  await page.until((m) => ("event" in m && m.event === "session" && m.session.status === "waiting" ? true : undefined));
  const { events } = await page.ask("session/open", { sessionId, after: 0 });
  const request = events.find((e) => e.type === "permission");
  if (request?.type !== "permission") throw new Error("It did not ask");
  for (const words of written) await page.ask("session/prompt", { sessionId, prompt: text(words) });
  const waiting = (await page.ask("session/open", { sessionId, after: 0 })).state.queue.length;
  await page.ask("session/answer", {
    sessionId,
    requestId: request.requestId,
    answer: { kind: "option", optionId: "yes" },
  });
  /** What was said after the tools, up to the end of this turn. */
  const talk = async (turns: number) => {
    await page.entry("turn_end", turns);
    const { events } = await page.ask("session/open", { sessionId, after: 0 });
    const done = events.findLastIndex((e) => e.type === "update" && e.update.sessionUpdate === "tool_call_update");
    return events.slice(done + 1).map((e) => {
      if (e.type === "prompt") return e.content.map((block) => (block.type === "text" ? block.text : "")).join();
      if (e.type !== "update" || e.update.sessionUpdate !== "agent_message_chunk") return e.type;
      return e.update.content.type === "text" ? `> ${e.update.content.text}` : "";
    });
  };
  return { waiting, talk };
}

test("the agent reads what was written while its tools ran, when the last is done; a command waits for the end", async () => {
  const { waiting, talk } = await whileToolsRun("tools", "one", "/compact", "two");
  expect(waiting).toBe(3);
  expect(await talk(2)).toEqual([
    "one",
    "two",
    "> Read one, two",
    "turn_end",
    "/compact",
    "> You said /compact",
    "turn_end",
  ]);
});

test("what a turn does not take any more goes into the next one together, up to a command", async () => {
  const { talk } = await whileToolsRun("last tool", "/tmp/a is wrong", "two", "/compact", "three");
  const said = await talk(4);
  expect(said.filter((words) => words.startsWith(">"))).toEqual([
    "> Read ",
    "> You said /tmp/a is wrong, two",
    "> You said /compact",
    "> You said three",
  ]);
});

test("a prompt written during a turn is sent after it, and stopping ends only the turn", async () => {
  const { ask, begin, entry } = await browser();
  const sessionId = await begin("wait");
  await ask("session/prompt", { sessionId, prompt: text("next") });
  const { state } = await ask("session/open", { sessionId, after: 0 });
  expect(state.queue).toHaveLength(1);
  // Not before the agent has the prompt: it would have nothing to stop.
  await Bun.sleep(300);
  await ask("session/cancel", { sessionId });
  expect(await entry("turn_end")).toMatchObject({ stopReason: "cancelled" });
  expect(await entry("turn_end", 2)).toMatchObject({ stopReason: "end_turn" });
});

test("what waits stays when the person stops the turn, until they write again", async () => {
  const { ask, begin, entry } = await browser();
  const sessionId = await begin("wait");
  await ask("session/prompt", { sessionId, prompt: text("next") });
  await ask("session/open", { sessionId, after: 0 });
  await written("prompted");
  await ask("session/cancel", { sessionId, stay: true });
  expect(await entry("turn_end")).toMatchObject({ stopReason: "cancelled" });
  await node.stop();
  node = start();
  const again = await browser();
  const { state } = await again.ask("session/open", { sessionId, after: 0 });
  expect(state.queue).toMatchObject([{ content: text("next"), stays: true }]);
  // What comes by itself does not take it along.
  await again.ask("session/send_later", { sessionId, at: Date.now(), id: "3", prompt: text("later") });
  await again.entry("turn_end");
  await again.ask("session/prompt", { sessionId, prompt: text("last") });
  await again.entry("turn_end", 2);
  expect(readFileSync(join(home, "prompted"), "utf8")).toBe("wait\nlater\nnext\n");
  const { events } = await again.ask("session/open", { sessionId, after: 0 });
  expect(events.at(-2)).toMatchObject({ update: { content: { text: "You said next, last" } } });
});

test("a command of the person's does not send what they stopped", async () => {
  const { ask, begin, entry } = await browser();
  const sessionId = await begin("wait");
  await ask("session/prompt", { sessionId, prompt: text("next") });
  await ask("session/open", { sessionId, after: 0 });
  await written("prompted");
  await ask("session/cancel", { sessionId, stay: true });
  await entry("turn_end");
  await ask("session/shell", { sessionId, command: "echo hi" });
  await entry("turn_end", 2);
  const { state } = await ask("session/open", { sessionId, after: 0 });
  expect(state.queue).toMatchObject([{ content: text("next"), stays: true }]);
});

test("a secret in a file is known again after a restart, before the first word is written", async () => {
  const { begin } = await browser();
  const sessionId = await begin("hello");
  await written("prompted");
  await node.stop();
  const folder = join(home, "data", "sessions", sessionId);
  const file = join(folder, "session.json");
  const { session } = JSON.parse(readFileSync(file, "utf8"));
  writeFileSync(join(session.cwd, ".env"), "KEY=hunter2-secret\n");
  await restartWith(sessionId, { secrets: [{ path: ".env", name: "KEY" }] });
  const { ask, entry } = await browser();
  await ask("session/open", { sessionId, after: 0 });
  await ask("session/shell", { sessionId, command: "cat .env" });
  expect(await entry("prompt")).toMatchObject({ content: [{ text: expect.stringContaining("KEY=[hidden]") }] });
});

test("what Veynode itself keeps is not in a log when an agent prints it, nor told to a page", async () => {
  const { ask, begin, entry, until, heard } = await browser();
  const sessionId = await begin("hello");
  await ask("session/open", { sessionId, after: 0 });
  await entry("turn_end");
  const config = { url: "http://127.0.0.1:9/mcp", headers: { Authorization: "Bearer hunter2-secret" } };
  await ask("server/add", { name: "shop", config });
  await ask("session/shell", { sessionId, command: `cat "${join(home, "data", "mcp-servers.json")}"` });
  await until(
    (said) => ("event" in said && said.event === "log" && /Bearer \[hidden\]/.test(JSON.stringify(said))) || undefined,
  );
  await node.stop();
  const log = readFileSync(join(home, "data", "sessions", sessionId, "events.jsonl"), "utf8");
  expect(log).toContain("Bearer [hidden]");
  for (const text of [log, JSON.stringify(heard)]) expect(text).not.toContain("hunter2-secret");
});

test("whoever asked hears that a chat was stopped, also when something stays in it", async () => {
  const { ask, begin, entry } = await browser();
  const sessionId = await begin("hello");
  await ask("session/open", { sessionId, after: 0 });
  await entry("turn_end");
  const worker = await begin("wait");
  await eventually(() => readFileSync(join(home, "prompted"), "utf8").includes("wait"));
  await restartFor(sessionId, worker);
  const again = await browser();
  expect(await lettersTo(again, sessionId, 1)).toMatchObject([{ kind: "failed" }]);
  await again.ask("session/retry", { sessionId: worker });
  await eventually(() => readFileSync(join(home, "prompted"), "utf8").match(/^wait$/gm)?.length === 2);
  await again.ask("session/prompt", { sessionId: worker, prompt: text("next") });
  await again.ask("session/cancel", { sessionId: worker, stay: true });
  expect(await lettersTo(again, sessionId, 2)).toMatchObject([{ kind: "failed" }, { kind: "stopped" }]);
});

test("that a chat is done which another agent began is told only once the person has written in it", async () => {
  const letter = (words: string) => writeLetter({ kind: "message", chat: "lead", from: "Fake", text: words });
  const { begin } = await browser();
  const sessionId = await begin(letter("one"));
  await written("prompted");
  await node.stop();
  const file = join(home, "data", "sessions", sessionId, "session.json");
  const { session } = JSON.parse(readFileSync(file, "utf8"));
  await restartWith(sessionId, { session: { ...session, startedBy: "lead" } });
  // The window has asked for it, and is closed since.
  const window = await browser();
  await window.ask("notices/set", { done: true });
  await restartWith(sessionId, {});
  const notify = spyOn(SystemNotices.prototype, "show").mockResolvedValue();
  const { ask, entry } = await browser();
  await ask("session/open", { sessionId, after: 0 });
  const told = async (words: string, turns: number) => {
    await ask("session/prompt", { sessionId, prompt: text(words) });
    await entry("turn_end", turns);
    jest.advanceTimersByTime(3000);
    await ask("session/open", { sessionId, after: 0 });
    return notify.mock.calls.length;
  };
  jest.useFakeTimers();
  try {
    expect(await told(letter("two"), 1)).toBe(0);
    expect(await told("three", 2)).toBe(1);
  } finally {
    notify.mockRestore();
    jest.useRealTimers();
  }
});

test("a chat that was done or broken off unseen is still so after a restart, until somebody looks at it", async () => {
  const { begin, until } = await browser();
  const [done, broken] = [await begin("hello"), await begin("wait")];
  await until((m) => ("event" in m && m.event === "session" && m.session.unseen ? m : undefined));
  await eventually(() => readFileSync(join(home, "prompted"), "utf8").includes("wait"));
  await restartWith(broken!);
  const { ask, until: hear } = await browser();
  const { sessions } = await hear((m) => ("event" in m && m.event === "hello" ? m : undefined));
  expect(sessions.filter(({ unseen }) => unseen).map(({ id }) => id)).toEqual(expect.arrayContaining([done, broken]));
  await ask("notices/attend", { ago: 0 });
  await ask("session/open", { sessionId: done, after: 0 });
  const seen = await hear((m) => ("event" in m && m.event === "session" && !m.session.unseen ? m.session : undefined));
  expect(seen.id).toBe(done);
});

test("sleep is held off once while agents work, until the last of them is done", async () => {
  const { ask, begin, entry } = await browser();
  const [first, second] = [await begin("wait"), await begin("wait")];
  await ask("session/open", { sessionId: first, after: 0 });
  // It goes on with this one, so it is not done with the first.
  await ask("session/prompt", { sessionId: first, prompt: text("hello") });
  await ask("session/cancel", { sessionId: first });
  await entry("turn_end", 2);
  expect(sleep).toEqual(["held off"]);
  // In the middle of its turn.
  await ask("session/remove", { sessionId: second });
  await eventually(() => sleep.length === 2);
  expect(sleep).toEqual(["held off", "let go"]);
});

test("sleep is not held off while all an agent does is wait for an answer", async () => {
  const { ask, begin, entry } = await browser();
  const sessionId = await begin("ask");
  await ask("session/open", { sessionId, after: 0 });
  await eventually(() => sleep.length === 2);
  const { events } = await ask("session/open", { sessionId, after: 0 });
  const request = events.find((e) => e.type === "permission");
  if (request?.type !== "permission") throw new Error("It did not ask");
  expect(sleep).toEqual(["held off", "let go"]);
  await ask("session/answer", { sessionId, requestId: request.requestId, answer: { kind: "option", optionId: "yes" } });
  await entry("turn_end");
  await eventually(() => sleep.length === 4);
  expect(sleep).toEqual(["held off", "let go", "held off", "let go"]);
});

test("the computer stays awake for as long as the person chose, from the start on", async () => {
  await (await browser()).ask("config/set", { preventSleep: "always" });
  expect(sleep).toEqual(["held off"]);
  await node.stop();
  node = start();
  expect(sleep).toEqual(["held off", "held off"]);
  await (await browser()).ask("config/set", { preventSleep: "never" });
  expect(sleep).toEqual(["held off", "held off", "let go"]);
});

test("an agent that crashes says why, and the next prompt starts it again", async () => {
  const { ask, begin, entry } = await browser();
  const sessionId = await begin("crash");
  await ask("session/open", { sessionId, after: 0 });
  const { events } = await ask("session/open", { sessionId, after: 0 });
  const error = events.find((e) => e.type === "error") ?? (await entry("error"));
  expect(error).toMatchObject({ message: "Fake stopped: out of memory" });
  await ask("session/prompt", { sessionId, prompt: text("again") });
  expect(await entry("turn_end")).toMatchObject({ stopReason: "end_turn" });
});

test("a turn that failed says of what, and the same is asked once more without a word of the person's", async () => {
  const { ask, begin, entry } = await browser();
  const sessionId = await begin("limit");
  await ask("session/open", { sessionId, after: 0 });
  const { events } = await ask("session/open", { sessionId, after: 0 });
  if (!events.some(({ type }) => type === "error")) await entry("error");
  const error = (await ask("session/open", { sessionId, after: 0 })).events.at(-1)!;
  const resetsAt = Date.parse("2026-12-24T10:00:00Z");
  expect(error).toMatchObject({ failure: { kind: "limit", agent: "Fake", words: "Limit reached", resetsAt } });
  await ask("session/retry", { sessionId });
  await entry("turn_end");
  const after = (await ask("session/open", { sessionId, after: error.seq })).events;
  expect(after).toMatchObject([
    { type: "prompt", content: [], again: true },
    { type: "update", update: { content: { text: "You said limit" } } },
    { type: "turn_end" },
  ]);
  await expect(ask("session/retry", { sessionId })).rejects.toThrow("nothing to try again");
});

test("where a sign-in has run out its program signs in beside the chat, and the agent starts anew for the next try", async () => {
  const shell = process.env.SHELL ?? LINE_SHELL;
  process.env.SHELL = LINE_SHELL;
  try {
    program.cli = join(home, "own");
    writeFileSync(program.cli, `#!/bin/sh\necho "$@" > '${join(home, "signed")}'\n`, { mode: 0o755 });
    program.signInWith = { here: "auth login", away: "auth login --code" };
    const { command } = program;
    let starts = 0;
    program.command = () => (starts++, command());
    const { ask, begin, entry } = await browser();
    const sessionId = await begin("signed out");
    await ask("session/open", { sessionId, after: 0 });
    while (!(await ask("session/open", { sessionId, after: 0 })).events.some(({ type }) => type === "error"))
      await Bun.sleep(20);
    const { events } = await ask("session/open", { sessionId, after: 0 });
    expect(events.at(-1)).toMatchObject({ failure: { kind: "sign_in", signsInTo: "fake" } });
    const tabId = await ask("bench/open", { sessionId, kind: "terminal", signsInTo: "fake" });
    await ask("terminal/open", { sessionId, tabId, channel: 1, after: 0, cols: 80, rows: 24 });
    await written("signed");
    expect(readFileSync(join(home, "signed"), "utf8")).toBe("auth login\n");
    expect(starts).toBe(1);
    rmSync(join(home, "signed"));
    const itself = (await ask("agent/sign_in", { id: "fake" }))!;
    expect(itself).toMatchObject({ title: "Sign in to Fake", signsInTo: "fake" });
    const { terminal } = (await ask("session/open", { sessionId: itself.id, after: 0 })).state;
    const grid = { channel: 2, after: 0, cols: 80, rows: 24 };
    await ask("terminal/open", { sessionId: itself.id, tabId: terminal!.id, ...grid });
    await written("signed");
    await ask("session/retry", { sessionId });
    await entry("turn_end");
    expect(starts).toBe(2);
  } finally {
    process.env.SHELL = shell;
  }
});

test("what nothing came of is asked for anew, without an end in between", async () => {
  const { ask, begin, entry } = await browser();
  const sessionId = await begin("slow");
  await ask("session/open", { sessionId, after: 0 });
  await written("prompted");
  await ask("session/retry", { sessionId });
  await entry("turn_end");
  expect((await ask("session/open", { sessionId, after: 0 })).events).toMatchObject([
    { type: "prompt", content: text("slow") },
    { type: "prompt", content: [], again: true },
    { type: "update", update: { content: { text: "You said slow" } } },
    { type: "turn_end", stopReason: "end_turn" },
  ]);
});

test("a chat goes on by itself after a limit only as long as the person wants it", async () => {
  const { ask, begin, entry } = await browser();
  const goesOnAt = async () => (await ask("session/open", { sessionId, after: 0 })).state.goesOnAt;
  const sessionId = await begin("hello");
  await ask("session/open", { sessionId, after: 0 });
  await entry("turn_end");
  await expect(ask("session/go_on", { sessionId, on: true })).rejects.toThrow("no limit");
  await ask("session/prompt", { sessionId, prompt: text("limit") });
  await entry("error");
  expect(await goesOnAt()).toBeNull();
  await ask("session/go_on", { sessionId, on: true });
  expect(await goesOnAt()).toBeGreaterThan(0);
  await node.stop();
  node = start();
  const again = await browser();
  expect((await again.ask("session/open", { sessionId, after: 0 })).state.goesOnAt).toBeGreaterThan(0);
  await again.ask("session/prompt", { sessionId, prompt: text("something else") });
  expect((await again.ask("session/open", { sessionId, after: 0 })).state.goesOnAt).toBeNull();
});

test("a letter of another chat waits for the end of a limit as well, and does not take back that the chat goes on then", async () => {
  const { ask, begin, entry } = await browser();
  const sessionId = await begin("limit");
  await ask("session/open", { sessionId, after: 0 });
  await entry("error");
  await ask("session/go_on", { sessionId, on: true });
  const worker = await begin("hello");
  await ask("session/open", { sessionId: worker, after: 0 });
  await entry("turn_end");
  await restartFor(sessionId, worker);
  const again = await browser();
  expect(await lettersTo(again, sessionId, 1)).toMatchObject([{ kind: "done", text: "You said hello" }]);
  const { state, events } = await again.ask("session/open", { sessionId, after: 0 });
  expect(state.goesOnAt).toBeGreaterThan(0);
  expect(state.queue).toHaveLength(1);
  expect(events.at(-1)?.type).toBe("error");
});

test("a letter of another chat does not take what waits into a failure that only the person can put right", async () => {
  const { ask, begin, entry } = await browser();
  const sessionId = await begin("signed out");
  await ask("session/prompt", { sessionId, prompt: text("next") });
  await ask("session/open", { sessionId, after: 0 });
  await entry("error");
  const worker = await begin("hello");
  await ask("session/open", { sessionId: worker, after: 0 });
  await entry("turn_end");
  await restartFor(sessionId, worker);
  const again = await browser();
  await lettersTo(again, sessionId, 1);
  const { state, events } = await again.ask("session/open", { sessionId, after: 0 });
  expect(state.queue).toHaveLength(2);
  expect(kinds(events)).toEqual(["prompt", "error"]);
  await again.ask("session/retry", { sessionId });
  await again.entry("turn_end", 2);
  expect(readFileSync(join(home, "prompted"), "utf8")).toBe("signed out\nhello\nsigned out\nnext\n");
});

test("what waits is not sent into the limit that the turn before it reached, and goes after that was tried again", async () => {
  const { ask, begin, entry } = await browser();
  const sessionId = await begin("limit");
  await ask("session/prompt", { sessionId, prompt: text("next") });
  await ask("session/open", { sessionId, after: 0 });
  await entry("error");
  expect((await ask("session/open", { sessionId, after: 0 })).state.queue).toMatchObject([{ content: text("next") }]);
  await ask("session/retry", { sessionId });
  await entry("turn_end", 2);
  const { events } = await ask("session/open", { sessionId, after: 0 });
  expect(kinds(events)).toEqual(["prompt", "error", "prompt", "update", "turn_end", "prompt", "update", "turn_end"]);
});

test("whoever asked hears that a chat failed, and how it went once that is tried again", async () => {
  const { ask, begin, entry } = await browser();
  const sessionId = await begin("hello");
  await ask("session/open", { sessionId, after: 0 });
  await entry("turn_end");
  const worker = await begin("slow");
  await eventually(() => readFileSync(join(home, "prompted"), "utf8").includes("slow"));
  await ask("session/prompt", { sessionId: worker, prompt: text("next") });
  await restartFor(sessionId, worker);
  expect(await lettersTo(await browser(), sessionId, 1)).toMatchObject([{ kind: "failed" }]);
  // It is not told again at each start.
  await node.stop();
  node = start();
  const again = await browser();
  await again.ask("session/retry", { sessionId: worker });
  expect(await lettersTo(again, sessionId, 2)).toMatchObject([
    { kind: "failed" },
    { kind: "done", text: "You said next" },
  ]);
});

test("whoever asked hears what a chat said that leaves a command running, after a while, and what came of the command", async () => {
  const { ask, begin, entry } = await browser();
  const sessionId = await begin("hello");
  await ask("session/open", { sessionId, after: 0 });
  await entry("turn_end");
  const worker = await begin("wait");
  await ask("session/prompt", { sessionId: worker, prompt: text("tests") });
  await restartFor(sessionId, worker);
  const again = await browser();
  await lettersTo(again, sessionId, 1);
  await again.ask("session/open", { sessionId: worker, after: 0 });
  jest.useFakeTimers();
  try {
    await again.ask("session/cancel", { sessionId: worker });
    await again.entry("turn_end");
    const state = async () => (await again.ask("session/open", { sessionId: worker, after: 0 })).state;
    while (!(await state()).tasks?.length) continue;
    expect(await lettersTo(again, sessionId, 1)).toHaveLength(1);
    jest.advanceTimersByTime(60_000);
  } finally {
    jest.useRealTimers();
  }
  const [, letter] = await lettersTo(again, sessionId, 2);
  expect(letter).toMatchObject({ kind: "done" });
  expect(letter!.text).toStartWith("You said tests");
  expect(letter!.text).toContain("bun test");
  await again.ask("session/stop_task", { sessionId: worker, taskId: "t1" });
  expect((await lettersTo(again, sessionId, 3)).slice(2)).toMatchObject([{ kind: "done", text: "All tests passed" }]);
  const record = JSON.parse(readFileSync(join(home, "data", "sessions", worker, "session.json"), "utf8"));
  expect(record.askers).toBeUndefined();
});

test("an agent that ends by itself is started again for what it is to do at a time", async () => {
  const { ask, begin, entry } = await browser();
  const sessionId = await begin("loop");
  await ask("session/open", { sessionId, after: 0 });
  await entry("turn_end");
  jest.useFakeTimers();
  try {
    for (const pid of pids()) process.kill(pid, "SIGKILL");
    // Whatever waits for it is only there once the node has heard of it.
    while (pids().length < 2) {
      await ask("session/open", { sessionId, after: 0 });
      jest.advanceTimersByTime(60_000);
    }
  } finally {
    jest.useRealTimers();
  }
  await eventually(() => runs(pids()[1]!));
});

test("what the person did in an App goes along again when nothing came of the prompt it went with", async () => {
  const first = await browser();
  const sessionId = await first.begin("hello");
  await first.ask("session/open", { sessionId, after: 0 });
  await first.entry("turn_end");
  await node.stop();
  const app = { id: "a", title: "Map", server: "maps", view: "v" };
  const log = join(home, "data", "sessions", sessionId, "events.jsonl");
  appendFileSync(log, `${JSON.stringify({ seq: 4, at: Date.now(), type: "app", app })}\n`);
  node = start();
  const { ask, entry } = await browser();
  await ask("session/open", { sessionId, after: 0 });
  await ask("app/note", { sessionId, appId: "a", text: "Rome", pressed: true });
  await ask("session/prompt", { sessionId, prompt: text("limit") });
  await entry("error");
  await ask("session/retry", { sessionId });
  const said = await entry("update");
  expect(said).toMatchObject({ update: { content: { text: expect.stringContaining("Rome") } } });
});

test("a prompt that finds the agent gone but not its adapter goes to a new one, as the first of a chat too", async () => {
  const { ask, begin, entry } = await browser();
  writeFileSync(join(home, "forgets"), "");
  const sessionId = await begin("one");
  await ask("session/open", { sessionId, after: 0 });
  await entry("turn_end");
  await ask("session/prompt", { sessionId, prompt: text("forget") });
  await entry("turn_end", 2);
  await ask("session/prompt", { sessionId, prompt: text("two") });
  await entry("turn_end", 3);
  const { events } = await ask("session/open", { sessionId, after: 0 });
  expect(events.at(-2)).toMatchObject({ type: "update", update: { content: { text: "You said two" } } });
  expect(kinds(events)).not.toContain("error");
});

test.each(["later", "with its chat"])("an agent that hangs is ended with what it started: %s", async (when) => {
  const { ask, begin } = await browser();
  const sessionId = await begin("hang");
  await eventually(() => existsSync(join(home, "pids")) && pids().length === 2);
  jest.useFakeTimers();
  try {
    await ask("session/cancel", { sessionId });
    if (when === "with its chat") await ask("session/remove", { sessionId });
    else jest.advanceTimersByTime(10_000);
    jest.advanceTimersByTime(10_000);
  } finally {
    jest.useRealTimers();
  }
  await eventually(() => !pids().some(runs));
});

test("sessions are still there after a restart and go on", async () => {
  const before = await browser();
  const sessionId = await before.begin("one");
  await before.ask("session/open", { sessionId, after: 0 });
  await before.until((m) => ("event" in m && m.event === "session" && m.session.status === "idle" ? true : undefined));
  await node.stop();
  node = start();
  const { ask, entry, hello } = await browser();
  expect(hello.sessions).toMatchObject([{ id: sessionId, title: "one", status: "idle" }]);
  expect((await ask("session/open", { sessionId, after: 0 })).events).toHaveLength(3);
  await ask("session/prompt", { sessionId, prompt: text("two") });
  expect(await entry("update")).toMatchObject({ update: { content: { text: "You said two" } } });
});

test("an App whose tool ran when the node stopped has no result any more", async () => {
  const sessionId = await (await browser()).begin("wait");
  await written("prompted");
  await node.stop();
  const app = { id: "slow", server: "prices", tool: "show", title: "Slow", input: {}, view: "v" };
  const file = join(home, "data", "sessions", sessionId, "events.jsonl");
  const seq = readFileSync(file, "utf8").trim().split("\n").length + 1;
  appendFileSync(file, `${JSON.stringify({ seq, at: 1, type: "app", app })}\n`);
  node = start();
  const { events } = await (await browser()).ask("session/open", { sessionId, after: 0 });
  expect(events.slice(1)).toMatchObject([{ type: "app" }, { type: "app_result", result: null }, { type: "error" }]);
});

test("the agent is asked for a title without the chat hearing of it", async () => {
  const { ask, begin, entry } = await browser();
  const sessionId = await begin("Fix the header");
  await ask("session/open", { sessionId, after: 0 });
  await entry("turn_end");
  expect(await ask("session/suggest_title", { sessionId })).toStartWith("You said");
  await ask("session/prompt", { sessionId, prompt: text("Thanks") });
  // Right after the prompt, the answer and the end of the first turn.
  expect(await entry("prompt")).toMatchObject({ seq: 4, content: text("Thanks") });
});

test("a session is called what its agent says, until the person renames it", async () => {
  const before = await browser();
  const sessionId = await before.begin("title");
  await before.ask("session/open", { sessionId, after: 0 });
  await before.entry("turn_end");
  const title = async () => (await browser()).hello.sessions[0]?.title;
  expect(await title()).toBe("The agent's title");
  await expect(before.ask("session/rename", { sessionId, title: "  " })).rejects.toThrow("title");
  await before.ask("session/rename", { sessionId, title: " Mine " });
  await node.stop();
  node = start();
  const { ask, entry } = await browser();
  await ask("session/open", { sessionId, after: 0 });
  await ask("session/prompt", { sessionId, prompt: text("title") });
  await entry("turn_end");
  expect(await title()).toBe("Mine");
});

test("an archived chat stays so until something happens in it, and one that works cannot be archived", async () => {
  const before = await browser();
  const sessionId = await before.begin("hello");
  await before.ask("session/open", { sessionId, after: 0 });
  await before.entry("turn_end");
  await before.until((m) => ("event" in m && m.event === "session" && m.session.status === "idle" ? true : undefined));
  await before.ask("session/archive", { sessionId, archived: true });
  await node.stop();
  node = start();
  const { ask, hello } = await browser();
  expect(hello.sessions[0]?.archivedAt).toBeNumber();
  await ask("session/prompt", { sessionId, prompt: text("wait") });
  const [session] = (await browser()).hello.sessions;
  expect(session).toMatchObject({ id: sessionId, status: "running" });
  expect(session?.archivedAt).toBeUndefined();
  await expect(ask("session/archive", { sessionId, archived: true })).rejects.toThrow("still working");
});

test("the tabs of a chat are closed while it is archived, and come back with it", async () => {
  const before = await browser();
  const sessionId = await before.begin("hello");
  await before.until((m) => ("event" in m && m.event === "session" && m.session.status === "idle" ? true : undefined));
  await before.ask("bench/open", { sessionId, kind: "web", url: "http://localhost:5173/" });
  await before.ask("bench/open", { sessionId, kind: "terminal" });
  await before.ask("bench/open", { sessionId, kind: "chat" });
  await before.ask("bench/open", { sessionId, kind: "details" });
  const kinds = async ({ ask }: Pick<typeof before, "ask">) =>
    (await ask("session/open", { sessionId, after: 0 })).state.bench.tabs.map(({ kind }): string => kind).toSorted();
  const all = ["chat", "details", "terminal", "web"];
  expect(await kinds(before)).toEqual(all);
  await before.ask("session/archive", { sessionId, archived: true });
  expect(await kinds(before)).toEqual(["details"]);
  await before.ask("session/archive", { sessionId, archived: false });
  expect(await kinds(before)).toEqual(all);
  await before.ask("session/archive", { sessionId, archived: true });
  await node.stop();
  node = start();
  const later = await browser();
  expect(await kinds(later)).toEqual(["details"]);
  // It comes back by itself. The shell has ended meanwhile.
  await later.ask("session/prompt", { sessionId, prompt: text("wait") });
  expect(await kinds(later)).toEqual(["chat", "details", "web"]);
});

test("a chat stays pinned when the node starts anew, and while it is archived", async () => {
  const before = await browser();
  const sessionId = await before.begin("hello");
  await before.until((m) => ("event" in m && m.event === "session" && m.session.status === "idle" ? true : undefined));
  await before.ask("session/pin", { sessionId, pinned: true });
  await before.ask("session/archive", { sessionId, archived: true });
  await node.stop();
  node = start();
  const { ask, hello } = await browser();
  expect(hello.sessions[0]?.pinnedAt).toBeNumber();
  await ask("session/pin", { sessionId, pinned: false });
  expect((await browser()).hello.sessions[0]?.pinnedAt).toBeUndefined();
});

test("only a folder that exists can be worked in, and the folder list shows the ones there are", async () => {
  const { ask } = await browser();
  const cwd = join(home, "nowhere");
  await expect(ask("session/create", { agent: "fake", cwd, config: {} })).rejects.toThrow("not a folder");
  expect((await ask("folder/list", { path: home })).folders.map(({ name }) => name)).toEqual(["data"]);
});

test("a session is set before its first prompt, and is nobody else's until then", async () => {
  const { ask, entry, until } = await browser();
  const { id: sessionId } = await ask("session/create", { agent: "fake", config: { model: "large" } });
  await ask("session/open", { sessionId, after: 0 });
  await until((m) => ("event" in m && m.event === "state" && m.state.starting === false ? true : undefined));
  const { state } = await ask("session/open", { sessionId, after: 0 });
  expect(state).toMatchObject({ starting: false, config: [{ id: "model", currentValue: "large" }, { id: "mode" }] });
  expect((await browser()).hello.sessions).toEqual([]);
  await ask("session/prompt", { sessionId, prompt: text("model") });
  expect(await entry("update")).toMatchObject({ update: { content: { text: "large" } } });
  expect((await browser()).hello.sessions).toMatchObject([{ id: sessionId, title: "model" }]);
});

test("what is chosen before the agent is there holds for the first prompt", async () => {
  const { ask, entry } = await browser();
  const { id: sessionId } = await ask("session/create", { agent: "fake", cwd: home, config: { model: "large" } });
  await ask("session/open", { sessionId, after: 0 });
  await ask("session/prompt", { sessionId, prompt: text("model") });
  expect(await entry("update")).toMatchObject({ update: { content: { text: "large" } } });
});

test("a session without a prompt goes when another takes its place, one with a prompt stays", async () => {
  const { ask, begin } = await browser();
  const create = () => ask("session/create", { agent: "fake", cwd: home, config: {} });
  const { id: unused } = await create();
  const sessionId = await begin("hello");
  await create();
  await expect(ask("session/open", { sessionId: unused, after: 0 })).rejects.toThrow("does not exist");
  await ask("session/open", { sessionId, after: 0 });
});

test("a session can be removed in the middle of a turn, and the node goes on", async () => {
  const { ask, begin, entry } = await browser();
  const sessionId = await begin("wait");
  await ask("session/open", { sessionId, after: 0 });
  await Bun.sleep(300);
  await ask("session/remove", { sessionId });
  await expect(ask("session/open", { sessionId, after: 0 })).rejects.toThrow("does not exist");
  await ask("session/open", { sessionId: await begin("hello"), after: 0 });
  expect(await entry("update")).toMatchObject({ update: { content: { text: "You said hello" } } });
});

test("without a folder a session gets an empty one, which goes with it unless there is something in it", async () => {
  const { ask } = await browser();
  const create = () => ask("session/create", { agent: "fake", config: {} });
  const unused = await create();
  expect(unused.noFolder).toBe(true);
  expect(readdirSync(unused.cwd)).toEqual([]);
  const { id: sessionId, cwd } = await create();
  expect(existsSync(unused.cwd)).toBe(false);
  await ask("session/prompt", { sessionId, prompt: text("hello") });
  writeFileSync(join(cwd, "made.txt"), "");
  await ask("session/remove", { sessionId });
  expect(readdirSync(cwd)).toEqual(["made.txt"]);
});

test("a session that is removed takes the prompts that wait in it along", async () => {
  const { ask, begin } = await browser();
  const sessionId = await begin("wait");
  await written("prompted");
  await ask("session/prompt", { sessionId, prompt: text("later") });
  await ask("session/remove", { sessionId });
  await eventually(() => !pids().some(runs));
  await Bun.sleep(300);
  expect(readFileSync(join(home, "prompted"), "utf8")).toBe("wait\n");
  expect(pids().filter(runs)).toEqual([]);
});

test("an agent that never gets ready is ended with its session", async () => {
  const { ask } = await browser();
  writeFileSync(join(home, "hang"), "");
  const create = () => ask("session/create", { agent: "fake", cwd: home, config: {} });
  await create();
  await written("pids");
  const [first] = pids();
  const { id: sessionId } = await create();
  await eventually(() => !runs(first!) && pids().length === 2);
  await ask("session/prompt", { sessionId, prompt: text("hello") });
  await ask("session/remove", { sessionId });
  await eventually(() => !pids().some(runs));
});

test("a session whose agent goes before the first prompt starts anew, set as it was", async () => {
  const { ask, entry } = await browser();
  const { id: sessionId } = await ask("session/create", { agent: "fake", cwd: home, config: {} });
  await ask("session/open", { sessionId, after: 0 });
  await ask("session/configure", { sessionId, configId: "model", value: "small" });
  const [first] = pids();
  process.kill(first!);
  await eventually(() => !runs(first!));
  await Bun.sleep(100);
  await ask("session/configure", { sessionId, configId: "model", value: "large" });
  await ask("session/prompt", { sessionId, prompt: text("model") });
  expect(await entry("update")).toMatchObject({ update: { content: { text: "large" } } });
});

test("what an agent says before the first prompt is kept", async () => {
  const { ask, entry } = await browser();
  writeFileSync(join(home, "notice"), "");
  const { id: sessionId } = await ask("session/create", { agent: "fake", cwd: home, config: {} });
  await ask("session/open", { sessionId, after: 0 });
  await entry("update");
  await ask("session/prompt", { sessionId, prompt: text("hello") });
  await entry("turn_end");
  await node.stop();
  node = start();
  const { events } = await (await browser()).ask("session/open", { sessionId, after: 0 });
  expect(kinds(events)).toEqual(["update", "prompt", "update", "turn_end"]);
});

test("the context is as large as the smallest size the agent says, and its parts come from the agent", async () => {
  const report = { used: 40, size: 100, parts: [{ name: "Messages", tokens: 40, kind: "used" as const, items: [] }] };
  const { ask, begin, entry } = await browser();
  const sessionId = await begin("usage");
  await ask("session/open", { sessionId, after: 0 });
  await entry("turn_end");
  expect((await ask("session/open", { sessionId, after: 0 })).state.usage).toEqual({ used: 30, size: 200 });
  expect(await ask("session/context", { sessionId })).toBeNull();
  program.readContext = async () => report;
  expect(await ask("session/context", { sessionId })).toEqual(report);
  expect((await ask("session/open", { sessionId, after: 0 })).state.usage).toEqual({ used: 40, size: 100 });
});

test("what the agent does in the background can be seen and stopped, and is over when the agent is", async () => {
  const { ask, begin, entry } = await browser();
  const sessionId = await begin("background");
  const tasks = async () => (await ask("session/open", { sessionId, after: 0 })).state.tasks;
  await ask("session/open", { sessionId, after: 0 });
  await entry("turn_end");
  expect(await tasks()).toEqual([
    { id: "t1", title: "Dev server", kind: "command", canStop: true },
    { id: "t2", title: "Look around", kind: "agent", canStop: true },
  ]);
  await ask("session/stop_task", { sessionId, taskId: "t1" });
  expect(await tasks()).toEqual([]);
  await ask("session/prompt", { sessionId, prompt: text("background") });
  await entry("turn_end", 2);
  await ask("session/prompt", { sessionId, prompt: text("crash") });
  await entry("error");
  expect(await tasks()).toEqual([]);
});

test("a page hears what runs in a chat that it does not have open, also when it comes later", async () => {
  const { ask, begin, until } = await browser();
  const sessionId = await begin("background");
  const runs = (wanted: string[]) =>
    until((m) =>
      "event" in m &&
      m.event === "running" &&
      m.running.sessionId === sessionId &&
      [...m.running.tasks, ...m.running.tabs].map(({ id }) => id).join() === wanted.join()
        ? true
        : undefined,
    );
  await runs(["t1", "t2"]);
  const tab = await ask("bench/open", { sessionId, kind: "terminal" });
  await runs(["t1", "t2", tab]);
  const [now] = (await browser()).hello.running!;
  expect([now!.sessionId, now!.tasks.length, now!.tabs.length]).toEqual([sessionId, 2, 1]);
  await ask("session/stop_task", { sessionId, taskId: "t1" });
  await ask("bench/close", { sessionId, tabIds: [tab] });
  await runs([]);
});

test("a chat is done only once what its agent does in the background is over, too", async () => {
  const { ask, begin, until } = await browser();
  const sessionId = await begin("background");
  const rested = (background: true | undefined) =>
    until((m) =>
      "event" in m && m.event === "session" && m.session.status === "idle" && m.session.background === background
        ? m.session
        : undefined,
    );
  expect((await rested(true)).endedAt).toBeUndefined();
  await ask("session/stop_task", { sessionId, taskId: "t1" });
  expect((await rested(undefined)).endedAt).toBeNumber();
});

test("what a chat did in the background is over after a restart, and the chat is done", async () => {
  const { begin, until } = await browser();
  const sessionId = await begin("background");
  await until((m) => ("event" in m && m.event === "session" && m.session.background ? true : undefined));
  await until((m) => ("event" in m && m.event === "session" && m.session.status === "idle" ? true : undefined));
  await restartWith(sessionId);
  const [session] = (await browser()).hello.sessions;
  expect(session!.background).toBeUndefined();
  expect(session!.endedAt).toBe(session!.updatedAt);
});

test("an agent nobody uses is stopped, but not while it does something in the background", async () => {
  const { ask, begin, entry } = await browser();
  const hour = 60 * 60_000;
  jest.useFakeTimers();
  try {
    const sessionId = await begin("background");
    const state = async () => (await ask("session/open", { sessionId, after: 0 })).state;
    await ask("session/open", { sessionId, after: 0 });
    await entry("turn_end");
    expect((await state()).tasks).toHaveLength(2);
    jest.advanceTimersByTime(hour);
    // Had it been stopped, there would be none.
    expect((await state()).tasks).toHaveLength(2);
    await ask("session/stop_task", { sessionId, taskId: "t1" });
    expect((await state()).tasks).toEqual([]);
    expect(pids().every(runs)).toBe(true);
    jest.advanceTimersByTime(hour);
  } finally {
    jest.useRealTimers();
  }
  await eventually(() => !pids().some(runs));
});

test("of the agents with nothing to do those used last stay, and the others start again when they are needed", async () => {
  const { ask, begin, until } = await browser();
  /** Until it has worked so many times. */
  const worked = (sessionId: string, times = 1) => {
    let [works, seen] = [false, 0];
    return until((m) => {
      if (!("event" in m) || m.event !== "session" || m.session.id !== sessionId) return undefined;
      if (works && m.session.status === "idle") seen++;
      works = m.session.status !== "idle";
      return seen === times ? true : undefined;
    });
  };
  const first = await begin("one");
  await worked(first);
  const loop = await begin("loop");
  await worked(loop);
  for (let i = 0; i < 3; i++) await worked(await begin("more"));
  // What one is to do at a time would end with it.
  await eventually(() => pids().filter(runs).length === 4);
  expect(runs(pids()[0]!)).toBe(false);
  await ask("session/prompt", { sessionId: first, prompt: text("again") });
  await worked(first, 2);
  expect((await ask("session/open", { sessionId: first, after: 0 })).events.at(-1)).toMatchObject({ type: "turn_end" });
  await node.stop();
  const before = pids().length;
  node = start();
  await eventually(() => pids().length === before + 1);
});

test("a log nobody has read for a while is read again from the disk, and goes on where it was", async () => {
  const { ask, begin, entry } = await browser();
  jest.useFakeTimers();
  try {
    const sessionId = await begin("one");
    const { events } = await ask("session/open", { sessionId, after: 0 });
    if (!events.some(({ type }) => type === "turn_end")) await entry("turn_end");
    const before = (await ask("session/open", { sessionId, after: 0 })).events;
    // As if it had been written by another run of the node: only what is read from the disk has it.
    const file = join(home, "data/sessions", sessionId, "events.jsonl");
    writeFileSync(file, readFileSync(file, "utf8").replaceAll("You said one", "It said one"));
    jest.advanceTimersByTime(5 * 60_000);
    await ask("session/prompt", { sessionId, prompt: text("two") });
    await entry("turn_end", 2);
    const after = (await ask("session/open", { sessionId, after: 0 })).events;
    expect(JSON.stringify(after)).toContain("It said one");
    expect(after.map(({ seq }) => seq)).toEqual(after.map((_, i) => i + 1));
    expect(after.length).toBeGreaterThan(before.length);
  } finally {
    jest.useRealTimers();
  }
});

test("a side chat knows what was said, is set as its parent, and only reads", async () => {
  const { ask, begin, entry } = await browser();
  const parent = await begin("hello");
  await ask("session/open", { sessionId: parent, after: 0 });
  await entry("turn_end");
  await ask("session/configure", { sessionId: parent, configId: "model", value: "large" });
  await ask("bench/open", { sessionId: parent, kind: "chat" });
  const tabs = async () => (await ask("session/open", { sessionId: parent, after: 0 })).state.bench.tabs;
  const [tab] = await tabs();
  if (tab?.kind !== "chat") throw new Error("There is no side chat");
  const { sessionId } = tab;
  await ask("session/open", { sessionId, after: 0 });
  await ask("session/prompt", { sessionId, prompt: text("who") });
  await entry("turn_end", 2);
  await expect(ask("session/configure", { sessionId, configId: "mode", value: "work" })).rejects.toThrow("only reads");
  await ask("session/prompt", { sessionId, prompt: text("begin") });
  await entry("turn_end", 3);
  const { events } = await ask("session/open", { sessionId, after: 0 });
  const said = events.flatMap((one) => (one.type === "update" && "content" in one.update ? [one.update.content] : []));
  expect(said).toMatchObject([{ text: "copy of s1, large, plan" }, { text: "cancelled" }]);
  expect(kinds(events)).not.toContain("permission");
  expect(await tabs()).toMatchObject([{ kind: "chat", title: "who" }]);
});

test("an agent without a mode that only reads gets no side chat, not even a tab for one", async () => {
  await withoutModes();
  const { ask, begin, entry } = await browser();
  const sessionId = await begin("hello");
  await ask("session/open", { sessionId, after: 0 });
  await entry("turn_end");
  await expect(ask("bench/open", { sessionId, kind: "chat" })).rejects.toThrow("Fake has no mode that only reads");
  expect((await ask("session/open", { sessionId, after: 0 })).state.bench.tabs).toEqual([]);
});

test("a side chat goes with its session, and with a tab that cannot come back", async () => {
  const { ask, begin, until } = await browser();
  const [first, second] = [await begin("one"), await begin("two")];
  for (const sessionId of [first, second]) await ask("bench/open", { sessionId, kind: "chat" });
  const sides = (sessions: { id: string; parentSessionId?: string }[]) =>
    sessions.flatMap(({ id, parentSessionId }) => (parentSessionId ? [{ id, of: parentSessionId }] : []));
  const [side, closed] = sides((await browser()).hello.sessions).toSorted((a) => (a.of === first ? -1 : 1));
  await ask("session/remove", { sessionId: first });
  await until((m) => ("event" in m && m.event === "session_removed" && m.sessionId === side!.id ? true : undefined));
  await ask("bench/close", { sessionId: second, tabIds: [`chat-${closed!.id}`] });
  expect(sides((await browser()).hello.sessions)).toEqual([closed!]);
  await node.stop();
  node = start();
  expect((await browser()).hello.sessions).toMatchObject([{ id: second }]);
});

test("side chats that ask or work go with their session, and so do their agents", async () => {
  const { ask, begin, entry, until } = await browser();
  const parent = await begin("one");
  await ask("session/open", { sessionId: parent, after: 0 });
  await entry("turn_end");
  for (const words of ["ask", "wait"])
    await ask("bench/open", { sessionId: parent, kind: "chat", prompt: text(words) });
  const sides = (await browser()).hello.sessions.flatMap(({ id, parentSessionId }) => (parentSessionId ? [id] : []));
  for (const sessionId of sides) await ask("session/open", { sessionId, after: 0 });
  await entry("permission");
  await eventually(() => readFileSync(join(home, "prompted"), "utf8").includes("wait"));
  await ask("session/remove", { sessionId: parent });
  for (const id of sides)
    await until((m) => ("event" in m && m.event === "session_removed" && m.sessionId === id ? true : undefined));
  await eventually(() => !pids().some(runs));
  expect(readdirSync(join(home, "data", "sessions"))).toHaveLength(1);
});

test("a side chat that worked when the node stopped is there again, also when it is read before its session", async () => {
  const { ask, begin, entry } = await browser();
  const parent = await begin("one");
  await ask("session/open", { sessionId: parent, after: 0 });
  await entry("turn_end");
  await ask("bench/open", { sessionId: parent, kind: "chat", prompt: text("wait") });
  await eventually(() => readFileSync(join(home, "prompted"), "utf8").includes("wait"));
  await node.stop();
  const { all } = SessionStore.prototype;
  const order = spyOn(SessionStore.prototype, "all").mockImplementation(function (this: SessionStore) {
    return all.call(this).toSorted((a) => (a.session.parentSessionId ? -1 : 1));
  });
  node = start();
  order.mockRestore();
  const { sessions } = (await browser()).hello;
  expect(sessions.map(({ parentSessionId }) => parentSessionId)).toEqual([parent, undefined]);
});

test("a side chat waits on the disk for its session, when that cannot be read", async () => {
  const { ask, begin } = await browser();
  const sessionId = await begin("one");
  await ask("bench/open", { sessionId, kind: "chat" });
  await node.stop();
  const file = join(home, "data", "sessions", sessionId, "session.json");
  const whole = readFileSync(file, "utf8");
  const warn = spyOn(console, "warn").mockImplementation(() => {});
  writeFileSync(file, "");
  node = start();
  expect((await browser()).hello.sessions).toEqual([]);
  await node.stop();
  writeFileSync(file, whole);
  node = start();
  expect((await browser()).hello.sessions).toHaveLength(2);
  warn.mockRestore();
});

test("what the disk did not take is written when the node stops, the session with its log", async () => {
  const warn = spyOn(console, "warn").mockImplementation(() => {});
  const { ask, begin, entry } = await browser();
  const sessionId = await begin("one");
  await ask("session/open", { sessionId, after: 0 });
  await entry("turn_end");
  const [record, log] = ["session.json", "events.jsonl"].map((name) => join(home, "data/sessions", sessionId, name));
  // They take nothing, as on a full disk: one is a folder now, the other can only be read.
  renameSync(record!, `${record}.away`);
  mkdirSync(record!);
  chmodSync(log!, 0o400);
  await ask("session/rename", { sessionId, title: "On a full disk" });
  await ask("session/prompt", { sessionId, prompt: text("two") });
  await entry("turn_end", 2);
  const { events } = await ask("session/open", { sessionId, after: 0 });
  rmSync(record!, { recursive: true });
  renameSync(`${record}.away`, record!);
  chmodSync(log!, 0o600);
  await node.stop();
  node = start();
  const again = await browser();
  expect(again.hello.sessions).toMatchObject([{ id: sessionId, title: "On a full disk" }]);
  expect((await again.ask("session/open", { sessionId, after: 0 })).events).toEqual(events);
  warn.mockRestore();
});

test("a second Veynode on the same port leaves the data of the first alone", async () => {
  const sessionId = await (await browser()).begin("ask");
  const log = join(home, "data", "sessions", sessionId, "events.jsonl");
  const before = readFileSync(log, "utf8");
  // To it the agent that works seems to be one that a crash ended.
  expect(() => start(node.port)).toThrow();
  expect(readFileSync(log, "utf8")).toBe(before);
});

test("another agent goes on with a chat, and each hears once what it has not seen", async () => {
  const before = await browser();
  const sessionId = await before.begin("title");
  await before.ask("session/open", { sessionId, after: 0 });
  await before.entry("turn_end");
  await before.ask("session/agent", { sessionId, agent: "other" });
  const said = async (page: typeof before, words: string, nth: number) => {
    await page.ask("session/prompt", { sessionId, prompt: text(words) });
    await page.entry("turn_end", nth);
    const { events } = await page.ask("session/open", { sessionId, after: 0 });
    const last = events.findLast((one) => one.type === "update")?.update;
    return last?.sessionUpdate === "agent_message_chunk" && last.content.type === "text" ? last.content.text : "";
  };
  expect(await said(before, "second", 2)).toMatch(/Person:\ntitle\n.*You said title\n<\/veynode_context>, second$/s);
  expect(await said(before, "third", 3)).toBe("You said third");
  await before.ask("session/agent", { sessionId, agent: "fake" });
  await node.stop();
  node = start();
  const after = await browser();
  // The agent that came later does not give it another title.
  expect(after.hello.sessions).toMatchObject([{ id: sessionId, agent: "fake", title: "The agent's title" }]);
  await after.ask("session/open", { sessionId, after: 0 });
  const back = await said(after, "fourth", 1);
  // From where it left on, and not what it was there for.
  expect(back).toMatch(/know by it\.\n\nPerson:\nsecond\n.*You said third\n<\/veynode_context>, fourth$/s);
  const { events } = await after.ask("session/open", { sessionId, after: 0 });
  expect(events.flatMap((one) => (one.type === "agent" ? [one.name] : []))).toEqual(["Other", "Fake"]);
});

test("an agent has missed nothing when the person only took back a right while another one had the chat", async () => {
  const { ask, begin, entry } = await browser();
  const sessionId = await begin("title");
  await ask("session/open", { sessionId, after: 0 });
  await entry("turn_end");
  const { events: before } = await ask("session/open", { sessionId, after: 0 });
  await ask("session/agent", { sessionId, agent: "other" });
  await node.stop();
  const taken = { seq: before.at(-1)!.seq + 1, at: Date.now(), type: "disallow", id: "a" };
  appendFileSync(join(home, "data", "sessions", sessionId, "events.jsonl"), `${JSON.stringify(taken)}\n`);
  node = start();
  const page = await browser();
  await page.ask("session/agent", { sessionId, agent: "fake" });
  await page.ask("session/prompt", { sessionId, prompt: text("second") });
  const { events } = await answer(page, sessionId, 2);
  expect(kinds(events).filter((kind) => kind !== "update")).toEqual([
    "prompt",
    "turn_end",
    "disallow",
    "prompt",
    "turn_end",
  ]);
});

/** What the agent said last, once it is done with so many prompts. */
async function answer({ ask }: Awaited<ReturnType<typeof browser>>, sessionId: string, prompts: number) {
  for (;;) {
    const { events } = await ask("session/open", { sessionId, after: 0 });
    const isDone = events.filter((e) => e.type === "prompt").length === prompts && events.at(-1)?.type === "turn_end";
    if (isDone) return { events, said: saidIn(events) };
    await Bun.sleep(20);
  }
}
const saidIn = (events: SessionEvent[]) =>
  events
    .flatMap((e) =>
      e.type === "update" && e.update.sessionUpdate === "agent_message_chunk" && e.update.content.type === "text"
        ? [e.update.content.text]
        : [],
    )
    .at(-1);
const promptsIn = (events: SessionEvent[]) => events.filter((e) => e.type === "prompt");

test("a message that is changed takes the place of the first, and the agent has forgotten what came of it", async () => {
  const page = await browser();
  const sessionId = await page.begin("one");
  await answer(page, sessionId, 1);
  await page.ask("session/prompt", { sessionId, prompt: text("two") });
  await answer(page, sessionId, 2);
  await page.ask("session/prompt", { sessionId, prompt: text("three") });
  const { events } = await answer(page, sessionId, 3);
  const { seq } = promptsIn(events)[1]!;
  expect(await page.ask("session/sent", { sessionId, seq })).toEqual(text("two"));

  const id = crypto.randomUUID();
  await page.ask("session/edit", { sessionId, seq, prompt: text("said"), id });
  // The page did not hear whether it arrived, and asks again.
  await page.ask("session/edit", { sessionId, seq, prompt: text("said"), id });
  await page.until((m) => ("event" in m && m.event === "log_cut" ? m : undefined));
  const after = await answer(page, sessionId, 2);
  expect(after.said).toBe("Before: one");
  expect(promptsIn(after.events)).toMatchObject([{ content: text("one") }, { seq, content: text("said") }]);
  expect(after.events.map((e) => e.seq)).toEqual(after.events.map((_, i) => after.events[0]!.seq + i));

  // The same from the disk.
  await node.stop();
  node = start();
  expect((await answer(await browser(), sessionId, 2)).events).toEqual(after.events);
});

test("an agent goes back in a copy of its session while its process before still has that open", async () => {
  const page = await browser();
  const sessionId = await page.begin("one");
  await answer(page, sessionId, 1);
  await page.ask("session/prompt", { sessionId, prompt: text("two") });
  const { events } = await answer(page, sessionId, 2);
  const { seq } = promptsIn(events)[1]!;
  writeFileSync(join(home, "in-use"), "");
  await page.ask("session/edit", { sessionId, seq, prompt: text("said"), id: crypto.randomUUID() });
  expect((await answer(page, sessionId, 2)).said).toBe("Before: one");
});

test("the first message can be changed as well: the agent begins anew", async () => {
  const page = await browser();
  const sessionId = await page.begin("one");
  const { events } = await answer(page, sessionId, 1);
  await page.ask("session/edit", {
    sessionId,
    seq: promptsIn(events)[0]!.seq,
    prompt: text("said"),
    id: crypto.randomUUID(),
  });
  expect((await answer(page, sessionId, 1)).said).toBe("Before: ");
});

test("an agent that cannot go back is told what was said before the message that was changed", async () => {
  const page = await browser();
  const sessionId = await page.begin("one");
  await answer(page, sessionId, 1);
  await page.ask("session/prompt", { sessionId, prompt: text("two") });
  const { events } = await answer(page, sessionId, 2);
  // It knows of one more message like that than there is here.
  await node.stop();
  writeFileSync(join(home, "said.json"), JSON.stringify({ s1: [["one"], ["two"], ["two"]] }));
  node = start();
  const again = await browser();
  const { seq } = promptsIn(events)[1]!;
  await again.ask("session/edit", { sessionId, seq, prompt: text("other"), id: crypto.randomUUID() });
  const { said } = await answer(again, sessionId, 2);
  expect(said).toContain("You said one");
  expect(said).not.toContain("two");
  expect(said).toEndWith("other");
});

test("a message is not changed while the agent works", async () => {
  const page = await browser();
  const sessionId = await page.begin("wait");
  const { events } = await page.ask("session/open", { sessionId, after: 0 });
  const { seq } = promptsIn(events)[0]!;
  await written("prompted");
  const asked = page.ask("session/edit", { sessionId, seq, prompt: text("one"), id: crypto.randomUUID() });
  await expect(asked).rejects.toThrow("still at work");
  await page.ask("session/cancel", { sessionId });
  await answer(page, sessionId, 1);
});

test("another chat goes on from before a message, and the first stays as it was", async () => {
  const page = await browser();
  const sessionId = await page.begin("one");
  await answer(page, sessionId, 1);
  const file = { type: "file" as const, name: "notes.txt", data: btoa("Milk") };
  await page.ask("session/prompt", { sessionId, prompt: [...text("two"), file] });
  const first = await answer(page, sessionId, 2);

  const { seq } = promptsIn(first.events)[1]!;
  const { session, prompt } = await page.ask("session/branch", { sessionId, seq });
  expect(prompt).toMatchObject([{ text: "two" }, { type: "path" }]);
  // The file is one of its own.
  await page.ask("session/remove", { sessionId });
  const copied = prompt[1] as { path: string };
  expect(readFileSync(copied.path, "utf8")).toBe("Milk");

  const { events } = await page.ask("session/open", { sessionId: session.id, after: 0 });
  expect(promptsIn(events)).toHaveLength(1);
  expect(events.at(-1)).toMatchObject({ type: "branch", sessionId });
  await page.ask("session/prompt", { sessionId: session.id, prompt: text("said") });
  expect((await answer(page, session.id, 2)).said).toBe("Before: one");
});

test("a copy of a chat has all of it, and the two go on apart", async () => {
  const page = await browser();
  const sessionId = await page.begin("one");
  await answer(page, sessionId, 1);
  const { session, prompt } = await page.ask("session/branch", { sessionId });
  expect(prompt).toEqual([]);
  expect(session).toMatchObject({ title: "one (2)", status: "idle" });
  while ((await page.ask("session/open", { sessionId: session.id, after: 0 })).state.starting) await Bun.sleep(20);
  await page.ask("session/prompt", { sessionId, prompt: text("two") });
  await answer(page, sessionId, 2);

  await page.ask("session/prompt", { sessionId: session.id, prompt: text("said") });
  const { events, said } = await answer(page, session.id, 2);
  expect(promptsIn(events)).toMatchObject([{ content: text("one") }, { content: text("said") }]);
  expect(said).toBe("Before: one");
});

test("a copy that nobody used before a restart does not know what was said in the first chat since", async () => {
  const page = await browser();
  const sessionId = await page.begin("one");
  await answer(page, sessionId, 1);
  const { session } = await page.ask("session/branch", { sessionId });
  while ((await page.ask("session/open", { sessionId: session.id, after: 0 })).state.starting) await Bun.sleep(20);
  await page.ask("session/prompt", { sessionId, prompt: text("two") });
  await answer(page, sessionId, 2);
  await node.stop();
  node = start();
  const again = await browser();
  await again.ask("session/prompt", { sessionId: session.id, prompt: text("said") });
  expect((await answer(again, session.id, 2)).said).toBe("Before: one");
});

test("an agent that cannot copy its session is told what was said in the chat", async () => {
  writeFileSync(join(home, "no-forks"), "");
  const page = await browser();
  const sessionId = await page.begin("one");
  await answer(page, sessionId, 1);
  const { session } = await page.ask("session/branch", { sessionId });
  await page.ask("session/prompt", { sessionId: session.id, prompt: text("two") });
  const { said } = await answer(page, session.id, 2);
  expect(said).toContain("You said one");
  expect(said).toEndWith("two");
});

test("a chat is not copied while its agent works", async () => {
  const page = await browser();
  const sessionId = await page.begin("wait");
  await written("prompted");
  await expect(page.ask("session/branch", { sessionId })).rejects.toThrow("still at work");
  await page.ask("session/cancel", { sessionId });
  await answer(page, sessionId, 1);
});

test("an agent whose code was changed starts anew in its chats, and one that was removed ends in them", async () => {
  const { ask, entry } = await browser();
  await ask("agent/add", { name: "Mine", command: program.command().join(" "), env: {} });
  const { id } = agents.installed().find(({ name }) => name === "Mine")!;
  const { id: sessionId } = await ask("session/create", { agent: id, cwd: home, config: {} });
  await ask("session/open", { sessionId, after: 0 });
  await ask("session/prompt", { sessionId, prompt: text("one") });
  await entry("turn_end");
  const before = pids().filter(runs);
  await agents.again("Mine");
  await eventually(() => !before.some(runs));
  await ask("session/prompt", { sessionId, prompt: text("wait") });
  await eventually(() => readFileSync(join(home, "prompted"), "utf8").includes("wait"));
  await ask("agent/remove", { id });
  expect(await entry("turn_end", 2)).toMatchObject({ stopReason: "cancelled" });
  await eventually(() => !pids().some(runs));
  await ask("session/prompt", { sessionId, prompt: text("two") });
  expect(await entry("error")).toMatchObject({ message: expect.stringContaining("Mine is not installed") });
});

test("what waits in a chat at rest is not sent when its agent is removed", async () => {
  const { ask, entry } = await browser();
  await ask("agent/add", { name: "Mine", command: program.command().join(" "), env: {} });
  const { id } = agents.installed().find(({ name }) => name === "Mine")!;
  const { id: sessionId } = await ask("session/create", { agent: id, cwd: home, config: {} });
  await ask("session/open", { sessionId, after: 0 });
  await ask("session/prompt", { sessionId, prompt: text("wait") });
  await entry("prompt");
  await ask("session/prompt", { sessionId, prompt: text("later") });
  await restartWith(sessionId);
  const again = await browser();
  await again.ask("agent/remove", { id });
  const { events, state } = await again.ask("session/open", { sessionId, after: 0 });
  expect(state.queue.map(({ content }) => content)).toEqual([text("later")]);
  expect(events.filter(({ type }) => type === "prompt")).toHaveLength(1);
});

test("an agent keeps its chat while it works, or while something of it runs in the background", async () => {
  const { ask, begin, entry } = await browser();
  const working = await begin("wait");
  await expect(ask("session/agent", { sessionId: working, agent: "other" })).rejects.toThrow("still at work");
  const sessionId = await begin("background");
  await ask("session/open", { sessionId, after: 0 });
  await entry("turn_end");
  await expect(ask("session/agent", { sessionId, agent: "other" })).rejects.toThrow("in the background");
});

test("an agent that goes on by itself after its turn is at work: it can ask, and it can be stopped", async () => {
  const { ask, begin, entry, until } = await browser();
  const sessionId = await begin("go on");
  await ask("session/open", { sessionId, after: 0 });
  await written("prompted");
  await ask("session/cancel", { sessionId });
  const { requestId } = await entry("permission");
  await ask("session/answer", { sessionId, requestId, answer: { kind: "option", optionId: "yes" } });
  await expect(ask("session/agent", { sessionId, agent: "other" })).rejects.toThrow("still at work");
  expect((await browser()).hello.sessions).toMatchObject([{ status: "running" }]);
  await ask("session/cancel", { sessionId });
  let isAnswered = false;
  await until((m) => {
    if (!("event" in m)) return undefined;
    if (m.event === "log") isAnswered ||= m.entries.some(({ type }) => type === "answer");
    return (isAnswered && m.event === "session" && m.session.status === "idle") || undefined;
  });
});

test.each(["the agent", "the node"])(
  "when %s ends in a turn that the agent began by itself, the chat says so",
  async (who) => {
    const { ask, begin, entry } = await browser();
    const sessionId = await begin("go on");
    await ask("session/open", { sessionId, after: 0 });
    await written("prompted");
    await ask("session/cancel", { sessionId });
    const { requestId } = await entry("permission");
    await ask("session/answer", { sessionId, requestId, answer: { kind: "option", optionId: "yes" } });
    if (who === "the agent") {
      for (const pid of pids()) process.kill(pid, "SIGKILL");
      await entry("error");
    } else {
      await node.stop();
      node = start();
    }
    const { events } = await (await browser()).ask("session/open", { sessionId, after: 0 });
    // After the end of the node it goes on by itself.
    expect(kinds(events).slice(0, 5)).toEqual(["prompt", "turn_end", "permission", "answer", "error"]);
    expect(events[4]).toMatchObject({ failure: { kind: who === "the agent" ? "stopped" : "restarted" } });
  },
);

test("a turn that the end of the node cut off goes on by itself: the agent is to look first at how far it got", async () => {
  const { ask, begin, entry } = await browser();
  const sessionId = await begin("tools");
  await ask("session/open", { sessionId, after: 0 });
  await entry("permission");
  await node.stop();
  node = start();
  await eventually(() => prompted().length === 2);
  expect(prompted()[1]).toStartWith("Veynode was restarted while you worked");
  const again = await browser();
  let all: string[];
  do all = kinds((await again.ask("session/open", { sessionId, after: 0 })).events);
  while (all.at(-1) !== "turn_end");
  expect(all.slice(-4)).toEqual(["error", "prompt", "update", "turn_end"]);
});

test("it does so once, and not when the person had stopped it", async () => {
  const { ask, begin } = await browser();
  const sessionId = await begin("wait");
  const stopped = await begin("hang");
  await written("prompted");
  await eventually(() => pids().length === 3);
  await ask("session/cancel", { sessionId: stopped });
  await node.stop();
  node = start();
  // Nothing was done yet: it is asked for the same.
  await eventually(() => prompted().length === 2);
  expect(prompted()).toEqual(["wait", "wait"]);
  await node.stop();
  node = start();
  const again = await browser();
  for (const id of [sessionId, stopped]) {
    const { events, state } = await again.ask("session/open", { sessionId: id, after: 0 });
    expect([events.at(-1)?.type, state.starting]).toEqual(["error", false]);
  }
});

test("the lists say of a chat that it failed, but not while it goes on by itself or when the person had stopped it", async () => {
  const { ask, begin, entry } = await browser();
  const listed = async (id: string) => (await browser()).hello.sessions.find((one) => one.id === id)!;
  const sessionId = await begin("limit");
  await ask("session/open", { sessionId, after: 0 });
  await entry("error");
  expect(await listed(sessionId)).toMatchObject({ status: "idle", failed: true });
  await ask("session/go_on", { sessionId, on: true });
  expect((await listed(sessionId)).failed).toBeUndefined();
  await ask("session/go_on", { sessionId, on: false });
  expect((await listed(sessionId)).failed).toBe(true);
  await ask("session/prompt", { sessionId, prompt: text("hello") });
  await entry("turn_end");
  expect((await listed(sessionId)).failed).toBeUndefined();

  const cut = await begin("wait");
  const stopped = await begin("hang");
  await eventually(() => prompted().length === 3 && pids().length === 4);
  await ask("session/cancel", { sessionId: stopped, stay: true });
  await restartWith(cut);
  expect(await listed(cut)).toMatchObject({ failed: true, unseen: true });
  const { failed, unseen, status } = await listed(stopped);
  expect([failed, unseen, status]).toEqual([undefined, undefined, "idle"]);
  const { events } = await (await browser()).ask("session/open", { sessionId: stopped, after: 0 });
  expect(kinds(events)).toEqual(["prompt", "turn_end"]);
});

/** Starts the node with the agents beside it, and again in a moment, while they go on. */
async function withKeeper(): Promise<() => Promise<void>> {
  await node.stop();
  isKept = true;
  node = start();
  return async () => {
    await node.stop(true);
    node = start();
  };
}

test("an agent goes on over a restart, and what it asked can still be answered: once, and in the same card", async () => {
  const again = await withKeeper();
  const { ask, begin, entry } = await browser();
  const sessionId = await begin("last tool");
  await ask("session/open", { sessionId, after: 0 });
  const { requestId } = await entry("permission");
  await ask("session/prompt", { sessionId, prompt: text("next") });
  // Twice: what is left to the next node is all there for the one after it.
  await again();
  await again();
  const page = await browser();
  const answer = { kind: "option" as const, optionId: "yes" };
  const { events, state } = await page.ask("session/open", { sessionId, after: 0 });
  expect([events.filter(({ type }) => type === "permission").length, state.queue.length]).toEqual([1, 1]);
  let isAnswered = false;
  while (!isAnswered)
    isAnswered = await page.ask("session/answer", { sessionId, requestId, answer }).then(
      () => true,
      () => false,
    );
  await page.entry("turn_end", 2);
  const all = await page.ask("session/open", { sessionId, after: 0 });
  expect(kinds(all.events).filter((type) => type !== "update")).toEqual([
    "prompt",
    "permission",
    "answer",
    "turn_end",
    "prompt",
    "turn_end",
  ]);
  expect([prompted(), pids().length]).toEqual([["last tool", "next"], 1]);
});

test("what an agent does in the background goes on over a restart too, and a turn can still be stopped", async () => {
  const again = await withKeeper();
  const { ask, begin, entry } = await browser();
  const beside = await begin("background");
  await ask("session/open", { sessionId: beside, after: 0 });
  await entry("turn_end");
  const working = await begin("wait");
  await eventually(() => prompted().includes("wait"));
  await again();
  const page = await browser();
  await page.ask("session/open", { sessionId: working, after: 0 });
  await page.ask("session/cancel", { sessionId: working });
  expect(await page.entry("turn_end")).toMatchObject({ stopReason: "cancelled" });
  const { state, events } = await page.ask("session/open", { sessionId: beside, after: 0 });
  expect([state.tasks?.length, events.at(-1)?.type]).toEqual([2, "turn_end"]);
  expect(pids()).toHaveLength(2);
});

test("a computer that is found right after a restart does not end what an agent does in the background", async () => {
  const again = await withKeeper();
  const { ask, begin, entry } = await browser();
  const sessionId = await begin("background");
  await ask("session/open", { sessionId, after: 0 });
  await entry("turn_end");
  // The node knows of the others only a moment after it started, and the agents then get other tools.
  const list = spyOn(Devices.prototype, "list").mockReturnValueOnce([]);
  list.mockReturnValue([{ id: "far", name: "Far", online: false }]);
  try {
    await again();
    const page = await browser();
    await page.ask("session/open", { sessionId, after: 0 });
    await page.ask("session/prompt", { sessionId, prompt: text("next") });
    await page.entry("turn_end");
    const { state } = await page.ask("session/open", { sessionId, after: 0 });
    expect([state.tasks?.length, prompted(), pids().length]).toEqual([2, ["background", "next"], 1]);
  } finally {
    list.mockRestore();
  }
});

test("an agent that ended while no node was there is started again, to go on; one that was not left ends", async () => {
  const again = await withKeeper();
  const { begin } = await browser();
  await begin("wait");
  await written("prompted");
  const [pid] = pids();
  await node.stop(true);
  expect(runs(pid!)).toBe(true);
  process.kill(pid!, "SIGKILL");
  // Its host has noticed, and had no other. Before that the next node would still take it, and see it end.
  await eventually(() => !existsSync(join(home, "data", meetingPlace("agents"))));
  node = start();
  await eventually(() => prompted().length === 2);
  await node.stop();
  await eventually(() => !pids().some(runs));
  node = start();
  await again();
});

test("a chat whose agent is lost and that does not go on by itself is one the person has yet to look at", async () => {
  await withKeeper();
  const { begin } = await browser();
  const sessionId = await begin("wait");
  await written("prompted");
  await node.stop(true);
  process.kill(pids()[0]!, "SIGKILL");
  await eventually(() => !existsSync(join(home, "data", meetingPlace("agents"))));
  // It went on once already.
  const file = join(home, "data", "sessions", sessionId, "session.json");
  writeFileSync(file, JSON.stringify({ ...JSON.parse(readFileSync(file, "utf8")), cut: "went on" }));
  node = start();
  const { hello, until } = await browser();
  const isTold = (one?: { failed?: boolean | undefined; unseen?: boolean | undefined }) => one?.failed && one.unseen;
  if (!isTold(hello.sessions.find(({ id }) => id === sessionId)))
    await until((m) => ("event" in m && m.event === "session" && isTold(m.session) ? m : undefined));
  expect(prompted()).toEqual(["wait"]);
});

test("another MCP server does not end what an agent does in the background", async () => {
  const { ask, begin, entry } = await browser();
  const sessionId = await begin("background");
  await ask("session/open", { sessionId, after: 0 });
  await entry("turn_end");
  await ask("server/add", { name: "notes", config: { command: "true", env: {} } });
  expect((await ask("session/open", { sessionId, after: 0 })).state.tasks).toHaveLength(2);
  // It learns of the server when it starts again.
  await ask("session/stop_task", { sessionId, taskId: "t1" });
  await eventually(() => !pids().some(runs));
});

test("what another agent did cannot be written down for this one: the prompt is there, and the chat goes on", async () => {
  const { ask, begin, entry } = await browser();
  const sessionId = await begin("x".repeat(70_000));
  await ask("session/open", { sessionId, after: 0 });
  await entry("turn_end");
  await ask("session/agent", { sessionId, agent: "other" });
  const files = join(home, "data/files", sessionId);
  rmSync(files, { recursive: true, force: true });
  writeFileSync(files, "");
  await ask("session/prompt", { sessionId, prompt: text("and now?") });
  await entry("error");
  expect(await entry("prompt", 1)).toMatchObject({ content: text("and now?") });
  expect((await browser()).hello.sessions).toMatchObject([{ status: "idle" }]);
});

test("a folder's icon is told to every page and is there after a restart", async () => {
  const [one, other] = [await browser(), await browser()];
  expect(one.hello.folderIcons).toEqual({});
  const icon = { kind: "cloud", color: "teal" };
  await one.ask("folder/icon", { path: "/work/a", icon });
  await one.ask("folder/icon", { path: "/work/b", icon: { kind: "server" } });
  await one.ask("folder/icon", { path: "/work/b", icon: null });
  const told = await other.until((m) => ("event" in m && m.event === "folder_icons" ? m : undefined));
  expect(told.folderIcons).toEqual({ "/work/a": icon });
  await node.stop();
  node = start();
  expect((await browser()).hello.folderIcons).toEqual({ "/work/a": icon });
});

test("a terminal's icon is told to every page and is there after a restart", async () => {
  const [one, other] = [await browser(), await browser()];
  const { id: sessionId } = await one.ask("terminal/create", { cwd: home });
  const icon = { kind: "cloud", color: "teal" };
  await one.ask("session/icon", { sessionId, icon });
  await other.until((m) => ("event" in m && m.event === "session" && m.session.icon ? true : undefined));
  await node.stop();
  node = start();
  const later = await browser();
  expect(later.hello.sessions).toMatchObject([{ id: sessionId, icon }]);
  await later.ask("session/icon", { sessionId, icon: null });
  expect((await browser()).hello.sessions[0]).not.toHaveProperty("icon");
});

test("a chat the agent has from elsewhere can be found, imported once, and goes on", async () => {
  const { ask, entry } = await browser();
  const find = (query: string, limit = 10) => ask("history/list", { agent: "fake", query, limit });
  const titles = async (query: string, limit?: number) => {
    const { sessions, more } = await find(query, limit);
    return [...sessions.map(({ title }) => title), more];
  };
  expect(await titles("")).toEqual(["Fix the header", "Fix the footer", false]);
  expect(await titles("", 1)).toEqual(["Fix the header", true]);
  expect(await titles("FOOTER fix")).toEqual(["Fix the footer", false]);
  const session = await ask("history/import", { agent: "fake", id: "p3" });
  expect(session).toMatchObject({ title: "Fix the footer", status: "idle", cwd: realpathSync(home) });
  expect(await ask("history/import", { agent: "fake", id: "p3" })).toEqual(session);
  expect(await titles("")).toEqual(["Fix the header", false]);
  const sessionId = session.id;
  const { events, state } = await ask("session/open", { sessionId, after: 0 });
  expect(kinds(events)).toEqual(["prompt", "update", "turn_end"]);
  expect(state.config).toMatchObject([{ id: "model" }, { id: "mode" }]);
  await ask("session/prompt", { sessionId, prompt: text("more") });
  expect(await entry("update")).toMatchObject({ update: { content: { text: "You said more" } } });
  await expect(ask("history/import", { agent: "fake", id: "p9" })).rejects.toThrow("does not have this chat");
});

test("what Veynode itself keeps is not in a chat that comes from elsewhere either", async () => {
  const { ask, until } = await browser();
  // The agent says just that in both.
  await ask("server/add", {
    name: "shop",
    config: { url: "http://127.0.0.1:9/mcp", headers: { Authorization: "Bearer hunter2-secret" } },
  });
  const imported = await ask("history/import", { agent: "fake", id: "p1" });
  await ask("config/set", { syncChats: true, syncSince: "all" });
  const synced = await until((m) =>
    "event" in m && m.event === "session" && m.session.title === "Fix the footer" ? m.session : undefined,
  );
  for (const { id } of [imported, synced]) {
    const { events } = await ask("session/open", { sessionId: id, after: 0 });
    expect(events[1]).toMatchObject({ update: { content: { text: "Fixed with [hidden]" } } });
  }
});

test("all sessions of an agent are chats while the person wants that, but none that they deleted", async () => {
  const { ask, until } = await browser();
  const comes = (title: string, after = 0) => {
    let seen = 0;
    return until((m) =>
      "event" in m && m.event === "session" && m.session.title === title && seen++ === after ? m.session : undefined,
    );
  };
  const goes = (id: string) =>
    until((m) => ("event" in m && m.event === "session_removed" && m.sessionId === id ? true : undefined));
  await ask("config/set", { syncChats: true, syncSince: "all" });
  const [header, footer] = await Promise.all([comes("Fix the header"), comes("Fix the footer")]);
  expect(footer.updatedAt).toBe(Date.parse("2026-12-01T10:00:00Z"));
  expect(kinds((await ask("session/open", { sessionId: footer.id, after: 0 })).events)).toEqual([
    "prompt",
    "update",
    "turn_end",
  ]);
  await ask("session/remove", { sessionId: header.id });
  await ask("session/prompt", { sessionId: footer.id, prompt: text("more") });
  await ask("config/set", { syncChats: false });
  await ask("history/import", { agent: "fake", id: "p1" }).then(({ id }) => ask("session/remove", { sessionId: id }));
  const own = await browser();
  // What they have written in stays.
  const { sessions } = await own.until((m) => ("event" in m && m.event === "hello" ? m : undefined));
  expect(sessions.map(({ title }) => title)).toEqual(["Fix the footer"]);
  await goes(header.id);
});

test("a command of the person's goes to the agent with what it printed, and comes back with the arrows", async () => {
  const { ask, begin, entry } = await browser();
  const before = await begin("hello");
  const sessionId = await begin("next");
  await ask("session/open", { sessionId, after: 0 });
  await ask("session/shell", { sessionId, command: "echo '<b>'" });
  const ran = "<bash-input>echo '<b>'</bash-input><bash-stdout>&lt;b&gt;\n</bash-stdout><bash-stderr></bash-stderr>";
  expect(await entry("prompt")).toMatchObject({ content: [{ text: ran }] });
  expect(await ask("session/prompts", { sessionId })).toEqual(["hello", "next", ran]);
  expect(await ask("session/prompts", { sessionId: before })).toEqual(["next", ran, "hello"]);
});

test("a command of the person's ends when they stop it, without a word to the agent", async () => {
  const { ask, begin, entry } = await browser();
  const sessionId = await begin("hello");
  await ask("session/open", { sessionId, after: 0 });
  await entry("turn_end");
  const ran = ask("session/shell", { sessionId, command: `echo $$ > ${join(home, "shell")}; sleep 60` });
  await written("shell");
  const pid = Number(readFileSync(join(home, "shell"), "utf8"));
  await ask("session/cancel", { sessionId });
  await ran;
  await eventually(() => !runs(pid));
  expect((await ask("session/open", { sessionId, after: 0 })).events).toHaveLength(3);
});

test("a command of the person's goes on when they send at once what waits for the turn", async () => {
  const { ask, begin, entry } = await browser();
  const sessionId = await begin("wait");
  await ask("session/open", { sessionId, after: 0 });
  await written("prompted");
  const [begun, ends] = [join(home, "begun"), join(home, "ends")];
  const command = `echo > ${begun}; until [ -e ${ends} ]; do sleep 0.05; done; echo RESULT`;
  const ran = ask("session/shell", { sessionId, command });
  await written("begun");
  await ask("session/prompt", { sessionId, prompt: text("next") });
  await ask("session/cancel", { sessionId });
  await entry("turn_end", 2);
  writeFileSync(ends, "");
  await ran;
  const { content } = await entry("prompt", 2);
  expect(content).toMatchObject([{ text: expect.stringContaining("<bash-stdout>RESULT") }]);
});

test("a command of the person's that they stop is all that ends in a chat that waits for its limit", async () => {
  const { ask, begin, entry } = await browser();
  const sessionId = await begin("limit");
  await ask("session/prompt", { sessionId, prompt: text("next") });
  await ask("session/open", { sessionId, after: 0 });
  await entry("error");
  await ask("session/go_on", { sessionId, on: true });
  const ran = ask("session/shell", { sessionId, command: `echo > ${join(home, "begun")}; sleep 60` });
  await written("begun");
  await ask("session/cancel", { sessionId });
  await ran;
  const { state } = await ask("session/open", { sessionId, after: 0 });
  expect(state.goesOnAt).toBeGreaterThan(0);
  expect(state.queue).toHaveLength(1);
});

test("the bench is the same on every page, and is there after a restart", async () => {
  const [one, other] = [await browser(), await browser()];
  const sessionId = await one.begin("hello");
  const { state } = await other.ask("session/open", { sessionId, after: 0 });
  expect(state.bench).toEqual({ tabs: [], canReopen: false });
  await one.ask("bench/open", { sessionId, kind: "desktop" });
  await one.ask("bench/open", { sessionId, kind: "own", app: "git" });
  await one.ask("bench/close", { sessionId, tabIds: ["git"] });
  const told = await other.until((m) =>
    "event" in m && m.event === "state" && m.state.bench?.canReopen ? m.state.bench : undefined,
  );
  const tabs = [{ id: "desktop", kind: "desktop" as const }];
  expect(told).toEqual({ tabs, canReopen: true });
  await node.stop();
  node = start();
  const later = await browser();
  const { bench } = (await later.ask("session/open", { sessionId, after: 0 })).state;
  expect(bench).toEqual({ tabs, canReopen: false });
  expect(await later.ask("bench/open", { sessionId, kind: "own", app: "git" })).toBe("git");
});

test("a file has one tab, and only those of the chat's folder are read", async () => {
  const { ask, begin } = await browser();
  const sessionId = await begin("hello");
  mkdirSync(join(home, "src"));
  writeFileSync(join(home, "src", "a.ts"), "const a = 1");
  const tabId = await ask("bench/open", { sessionId, kind: "file", path: "src/a.ts" });
  expect(await ask("bench/open", { sessionId, kind: "file", path: join(home, "src", "a.ts") })).toBe(tabId);
  const { bench } = (await ask("session/open", { sessionId, after: 0 })).state;
  const [tab] = bench.tabs;
  if (tab?.kind !== "file") throw new Error("It is no file");
  expect(await ask("file/read", { sessionId, path: tab.path })).toMatchObject({ kind: "text", text: "const a = 1" });
  await expect(ask("file/read", { sessionId, path: "/etc/hosts" })).rejects.toThrow("outside the chat's folder");
  const listing = await ask("file/list", { sessionId, folders: ["src", "/etc", "../.."] });
  expect(listing?.folders).toEqual([{ path: "src", entries: [{ name: "a.ts" }] }]);
});

test("only a file that is in the chat's folder, or that its agent wrote, is written", async () => {
  const { ask, begin } = await browser();
  const sessionId = await begin("hello");
  const outside = mkdtempSync(join(tmpdir(), "outside-"));
  try {
    writeFileSync(join(outside, "a.txt"), "theirs");
    symlinkSync(join(outside, "a.txt"), join(home, "link.txt"));
    writeFileSync(join(home, "own.txt"), "one");
    const own = await ask("file/read", { sessionId, path: "own.txt" });
    expect(own).toMatchObject({ edit: true });
    const { version } = own!;
    expect(await ask("file/write", { sessionId, path: "own.txt", text: "two", version })).toMatchObject({
      kind: "saved",
    });
    for (const path of ["link.txt", join(outside, "a.txt"), join(outside, "new.txt"), "../new.txt"])
      await expect(ask("file/write", { sessionId, path, text: "x", version: "missing" })).rejects.toThrow(
        "outside the chat's folder",
      );
    expect(readFileSync(join(outside, "a.txt"), "utf8")).toBe("theirs");
  } finally {
    rmSync(outside, { recursive: true });
  }
});

test("a file that is opened from an empty tab takes its place", async () => {
  const { ask, begin } = await browser();
  const sessionId = await begin("hello");
  const instead = await ask("bench/open", { sessionId, kind: "blank" });
  const tabId = await ask("bench/open", { sessionId, kind: "file", path: "a.ts", instead });
  const { bench } = (await ask("session/open", { sessionId, after: 0 })).state;
  expect(bench.tabs.map(({ id }) => id)).toEqual([tabId]);
});

test("a terminal goes on without a page and without the node, until its session is removed", async () => {
  const shell = process.env.SHELL ?? LINE_SHELL;
  process.env.SHELL = LINE_SHELL;
  try {
    const page = await browser();
    const sessionId = await page.begin("hello");
    const tabId = await page.ask("bench/open", { sessionId, kind: "terminal" });
    const grid = { cols: 90, rows: 30 };
    await page.ask("terminal/open", { sessionId, tabId, channel: 7, after: 0, ...grid });
    page.type(7, "pwd -P; echo $$ > pid\n");
    await page.prints(7, realpathSync(home));
    await written("pid");
    const pid = Number(readFileSync(join(home, "pid"), "utf8"));
    page.close();
    await node.stop();
    node = start();
    const later = await browser();
    const { bench } = (await later.ask("session/open", { sessionId, after: 0 })).state;
    expect(bench.tabs.at(-1)).toEqual({ id: tabId, kind: "terminal", title: "Terminal", ended: false });
    await later.ask("terminal/open", { sessionId, tabId, channel: 1, after: 0, ...grid });
    await later.prints(1, realpathSync(home));
    later.type(1, "echo pid=$$\n");
    await later.prints(1, `pid=${pid}`);
    await later.ask("session/remove", { sessionId });
    await eventually(() => !runs(pid));
  } finally {
    process.env.SHELL = shell;
  }
});

test("a terminal goes to Global with its shell, and one that starts there is in the folder it came from", async () => {
  const shell = process.env.SHELL ?? LINE_SHELL;
  process.env.SHELL = LINE_SHELL;
  try {
    const [page, other] = [await browser(), await browser()];
    const to = page.hello.global!.session.id;
    const sessionId = await page.begin("hello");
    const tabId = await page.ask("bench/open", { sessionId, kind: "terminal" });
    const grid = { after: 0, cols: 200, rows: 30 };
    await page.ask("terminal/open", { sessionId, tabId, channel: 1, ...grid });
    page.type(1, "here=kept; echo so it is $here\n");
    await page.prints(1, "so it is kept");
    await page.ask("bench/send", { sessionId, tabId, to });
    const tab = { id: tabId, kind: "terminal" as const, title: "Terminal", ended: false };
    // Every page is told, whatever it has open.
    const told = await other.until((m) => ("event" in m && m.event === "global" ? m.bench.tabs : undefined));
    expect(told).toEqual([{ ...tab, cwd: home }]);
    await other.ask("terminal/open", { sessionId: to, tabId, channel: 1, ...grid });
    other.type(1, "echo still $here\n");
    await other.prints(1, "still kept");

    // Nobody has looked at this one, so it has no shell yet.
    const second = await page.ask("bench/open", { sessionId, kind: "terminal" });
    await page.ask("bench/send", { sessionId, tabId: second, to });
    await other.ask("terminal/open", { sessionId: to, tabId: second, channel: 2, ...grid });
    other.type(2, "echo in $(pwd -P)\n");
    await other.prints(2, `in ${realpathSync(home)}`);

    await other.ask("bench/send", { sessionId: to, tabId, to: sessionId });
    expect((await page.ask("session/open", { sessionId, after: 0 })).state.bench.tabs).toEqual([tab]);
    expect((await page.ask("session/open", { sessionId: to, after: 0 })).state.bench.tabs).toEqual([
      // Two of a name cannot be told apart.
      { ...tab, id: second, title: "Terminal 2", cwd: home },
    ]);
  } finally {
    process.env.SHELL = shell;
  }
});

test("a session can be a terminal that starts an agent's own program once, and is there after a restart", async () => {
  const shell = process.env.SHELL ?? LINE_SHELL;
  process.env.SHELL = LINE_SHELL;
  try {
    const cli = join(home, "own");
    writeFileSync(cli, `#!/bin/sh\necho ran >> '${join(home, "ran")}'\necho "at $(pwd -P), it is $((20 + 22))"\n`, {
      mode: 0o755,
    });
    program.cli = cli;
    const page = await browser();
    const { id: sessionId, agent, title } = await page.ask("terminal/create", { agent: "fake", cwd: home });
    expect({ agent, title }).toEqual({ agent: undefined, title: "Fake" });
    const got = join(home, "got");
    program.install = `echo one >> '${got}'`;
    const toInstall = (await page.ask("agent/install", { id: "fake", inTerminal: true }))!;
    expect(toInstall.title).toBe("Install Fake");
    const { terminal } = (await page.ask("session/open", { sessionId: toInstall.id, after: 0 })).state;
    const itsGrid = { channel: 2, after: 0, cols: 200, rows: 30 };
    await page.ask("terminal/open", { sessionId: toInstall.id, tabId: terminal!.id, ...itsGrid });
    await page.prints(2, "echo one");
    // It waits for the person's Enter, so there may be more words before it.
    page.type(2, " two\r");
    await eventually(() => existsSync(got) && readFileSync(got, "utf8") !== "");
    expect(readFileSync(got, "utf8")).toBe("one two\n");
    // The page has Run for it, and hears when it is over.
    expect((await page.ask("agent/install", { id: "fake", inTerminal: true }))!.id).toBe(toInstall.id);
    const installing = (runs: true | undefined, since: number) =>
      page.until((m) => {
        if (!("event" in m) || m.event !== "session" || m.session.id !== toInstall.id) return undefined;
        return m.session.installs?.runs === runs && --since < 0 ? m.session : undefined;
      });
    await installing(undefined, 1);
    await page.ask("terminal/install", { sessionId: toInstall.id });
    await installing(undefined, 2);
    expect(readFileSync(got, "utf8")).toBe("one two\none\n");
    await page.ask("session/remove", { sessionId: toInstall.id });
    expect((await page.ask("terminal/create", { cwd: home })).title).toBe("Terminal");
    expect((await page.ask("terminal/create", { cwd: home })).title).toBe("Terminal 2");
    const { state } = await page.ask("session/open", { sessionId, after: 0 });
    const { id: tabId } = state.terminal!;
    const grid = { cols: 200, rows: 30 };
    await page.ask("terminal/open", { sessionId, tabId, channel: 1, after: 0, ...grid });
    await page.prints(1, `at ${realpathSync(home)}, it is 42`);
    await expect(page.ask("session/prompt", { sessionId, prompt: text("hi") })).rejects.toThrow("no agent works in it");
    page.close();
    await node.stop();
    node = start();
    const later = await browser();
    expect(later.hello.sessions.map((session) => session.title).toSorted()).toEqual(["Fake", "Terminal", "Terminal 2"]);
    await later.ask("terminal/open", { sessionId, tabId, channel: 1, after: 0, ...grid });
    await later.prints(1, "it is 42");
    later.type(1, "echo $$ > pid\n");
    const pidFile = join(home, "pid");
    await eventually(() => existsSync(pidFile) && readFileSync(pidFile, "utf8") !== "");
    const pid = Number(readFileSync(pidFile, "utf8"));
    expect(readFileSync(join(home, "ran"), "utf8")).toBe("ran\n");
    await later.ask("session/remove", { sessionId });
    await eventually(() => !runs(pid));
  } finally {
    process.env.SHELL = shell;
  }
});

test("an install goes on over a restart of the node, and nothing that runs once it is done counts as one", async () => {
  const shell = process.env.SHELL ?? LINE_SHELL;
  process.env.SHELL = LINE_SHELL;
  try {
    const [begun, gate, got] = ["begun", "gate", "got"].map((name) => join(home, name)) as [string, string, string];
    program.install = `touch '${begun}'; until [ -f '${gate}' ]; do sleep 0.05; done; touch '${got}'`;
    program.installed = () => existsSync(got);
    const page = await browser();
    const { id: sessionId } = (await page.ask("agent/install", { id: "fake", inTerminal: true }))!;
    const tabId = (await page.ask("session/open", { sessionId, after: 0 })).state.terminal!.id;
    const grid = { after: 0, cols: 200, rows: 30 };
    await page.ask("terminal/open", { sessionId, tabId, channel: 1, ...grid });
    await page.ask("terminal/install", { sessionId });
    await eventually(() => existsSync(begun));
    page.close();
    await node.stop();
    node = start();
    const later = await browser();
    const runs = ({ sessions }: typeof later.hello) => sessions.find(({ id }) => id === sessionId)!.installs!.runs;
    expect(runs(later.hello)).toBe(true);
    writeFileSync(gate, "");
    await later.until((m) => ("event" in m && m.event === "session" && !m.session.installs?.runs ? true : undefined));
    expect(existsSync(got)).toBe(true);
    await later.ask("terminal/open", { sessionId, tabId, channel: 1, ...grid });
    later.type(1, "echo $((20 + 22)); sleep 1\r");
    await later.prints(1, "42");
    expect(runs((await browser()).hello)).toBeUndefined();
  } finally {
    process.env.SHELL = shell;
  }
});

test("Git can be switched off, which takes its tab from every session, and on again", async () => {
  const [one, other] = [await browser(), await browser()];
  expect(one.hello.config.git).toBe(true);
  const [open, closed] = [await one.begin("hello"), await one.begin("hello")];
  for (const sessionId of [open, closed]) await one.ask("bench/open", { sessionId, kind: "own", app: "git" });
  await one.ask("bench/close", { sessionId: closed, tabIds: ["git"] });
  await one.ask("config/set", { git: false });
  const told = await other.until((m) => ("event" in m && m.event === "config" ? m : undefined));
  expect(told.config.git).toBe(false);
  const benchOf = async (page: typeof one, sessionId: string) =>
    (await page.ask("session/open", { sessionId, after: 0 })).state.bench;
  for (const sessionId of [open, closed]) expect(await benchOf(one, sessionId)).toEqual({ tabs: [], canReopen: false });
  await node.stop();
  node = start();
  const later = await browser();
  expect(later.hello.config.git).toBe(false);
  const fresh = await later.begin("hello");
  expect((await benchOf(later, fresh)).tabs).toEqual([]);
  await expect(later.ask("bench/open", { sessionId: fresh, kind: "own", app: "git" })).rejects.toThrow("switched off");
  await later.ask("config/set", { git: true });
  expect(await later.ask("bench/open", { sessionId: fresh, kind: "own", app: "git" })).toBe("git");
});

test("the desktop is watched by many and controlled by one", async () => {
  const engine = join(home, "relay-engine");
  // Says who came, and repeats what it is sent. Another that takes the control sends the one before away.
  writeFileSync(
    engine,
    `#!${process.execPath}
const arg = (name) => process.argv[process.argv.indexOf(name) + 1];
const token = (await Bun.file(arg("--token-file")).text()).trim();
let owner;
let copied = "";
Bun.serve({
  hostname: "127.0.0.1",
  port: Number(arg("--port")),
  async fetch(request, server) {
    const { pathname } = new URL(request.url);
    if (pathname === "/clipboard" && request.headers.get("authorization") === "Bearer " + token) {
      if (request.method === "POST") copied = await request.text();
      return Response.json({ text: copied });
    }
    if (!request.headers.get("sec-websocket-protocol")?.includes("bearer." + token)) return new Response("", { status: 401 });
    return server.upgrade(request, { data: new URL(request.url).search }) ? undefined : new Response("", { status: 400 });
  },
  websocket: {
    open(socket) {
      if (socket.data.startsWith("?take=1")) [owner?.close(4001, "taken"), (owner = socket)];
      socket.send(new TextEncoder().encode(" ".repeat(13) + socket.data));
    },
    message: (socket, message) => void socket.send(message),
  },
});
`,
    { mode: 0o755 },
  );
  engineFile = engine;
  try {
    const [one, other] = [await browser(), await browser()];
    // What a terminal's output starts with, which `prints` leaves out.
    const head = " ".repeat(13);
    await one.ask("desktop/open", { channel: 7, control: false });
    await one.prints(7, "?view=1");
    await one.ask("desktop/open", { channel: 8, control: true });
    one.type(8, `${head}a key`);
    await one.prints(8, "a key");
    await one.ask("desktop/clipboard", { channel: 8, text: "copied" });
    expect(await one.ask("desktop/clipboard", { channel: 8 })).toBe("copied");
    await expect(one.ask("desktop/clipboard", { channel: 7 })).rejects.toThrow("has the control");
    await other.ask("desktop/open", { channel: 7, control: true, sound: "opus" });
    await other.prints(7, "?take=1&audio=1");
    expect(await one.until((m) => ("event" in m && m.event === "desktop_closed" ? m : undefined))).toMatchObject({
      channel: 8,
      taken: true,
    });
  } finally {
    engineFile = undefined;
  }
});

test("an agent this computer does not have is not offered", async () => {
  program.installed = () => false;
  expect((await browser()).hello.agents.map(({ id }) => id)).toEqual(["other"]);
});

test("files and an empty folder that a crash left behind go at the next start", async () => {
  const left = join(home, "data", "folders", "left");
  const files = join(home, "data", "files", "left");
  mkdirSync(left);
  mkdirSync(files);
  await node.stop();
  node = start();
  expect(existsSync(left)).toBe(false);
  expect(existsSync(files)).toBe(false);
});

test("a page that paused a chat gets none of its log until it opens it again, and all else", async () => {
  const [page, other] = [await browser(), await browser()];
  const sessionId = await page.begin("who");
  for (const { ask } of [page, other]) await ask("session/open", { sessionId, after: 0 });
  await eventually(() => page.heard.some((m) => "event" in m && m.event === "session" && m.session.status === "idle"));
  await page.ask("session/pause", { sessionId });
  const from = page.heard.length;
  await other.ask("session/prompt", { sessionId, prompt: text("model") });
  await other.entry("turn_end");
  await other.ask("session/configure", { sessionId, configId: "model", value: "large" });
  await eventually(() => page.heard.slice(from).some((m) => "event" in m && m.event === "state"));
  expect(page.heard.slice(from).some((m) => "event" in m && m.event === "log")).toBe(false);

  const { events } = await page.ask("session/open", { sessionId, after: 0 });
  expect(events.filter(({ type }) => type === "prompt")).toHaveLength(2);
  await other.ask("session/prompt", { sessionId, prompt: text("who") });
  await page.entry("turn_end");
});
