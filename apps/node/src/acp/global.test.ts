import { afterEach, beforeEach, expect, test } from "bun:test";
import { defaultConfig, type SessionEntry, type SessionEvent } from "@veynode/protocol";
import { mkdirSync, mkdtempSync, readdirSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { TerminalClient } from "../bench/terminal-client";
import type { WebPages } from "../bench/web/pages";
import type { Screens } from "../mcp/screens";
import { McpConfigStore } from "../mcp/config";
import { McpEntry } from "../mcp/entry";
import { McpServers } from "../mcp/servers";
import { ConfigStore } from "../store/config";
import { SessionStore } from "../store/session-store";
import { Awake } from "./awake";
import type { BaseSession } from "./base-session";
import { IdleAgents } from "./idle-agents";
import { KnownAgents } from "./known-agents";
import type { Scheduled } from "./scheduled";
import { Sessions } from "./sessions";

/** An App on a page of its own, and a tool that the person has to allow. */
const SERVER = `
const tools = [
  { name: "board", inputSchema: { type: "object" }, _meta: { ui: { resourceUri: "ui://board", entrypoints: [{ type: "global" }] } } },
  { name: "send", inputSchema: { type: "object" } },
];
const answer = {
  initialize: ({ protocolVersion }) => ({ protocolVersion, capabilities: { tools: {}, resources: {} }, serverInfo: { name: "board", version: "1" } }),
  "tools/list": () => ({ tools }),
  "tools/call": ({ name }) => ({ content: [{ type: "text", text: name + " is done" }] }),
  "resources/read": ({ uri }) => ({ contents: [{ uri, mimeType: "text/html;profile=mcp-app", text: "<p>Board</p>" }] }),
};
require("node:readline").createInterface({ input: process.stdin }).on("line", (line) => {
  const { id, method, params } = JSON.parse(line);
  if (id === undefined) return;
  const reply = answer[method] ? { result: answer[method](params ?? {}) } : { error: { code: -32601, message: "Method not found" } };
  console.log(JSON.stringify({ jsonrpc: "2.0", id, ...reply }));
});
`;

let home: string;
let servers: McpServers;
let sessions: Sessions;
let logged: SessionEvent[];

function start(): void {
  servers = new McpServers(new McpConfigStore(home), { get: () => defaultConfig }, { git: [] });
  sessions = new Sessions(
    {
      agents: new KnownAgents([], home),
      store: new SessionStore(join(home, "data")),
      servers,
      config: new ConfigStore(home),
      terminals: new TerminalClient(home, []),
      screens: {} as Screens,
      others: () => [],
      web: {} as WebPages,
      isVeynode: () => false,
      secrets: () => [],
      isTaken: () => false,
      storeApps: () => Promise.resolve([]),
      appear: () => 0,
      entry: new McpEntry(),
      awake: new Awake(
        () => () => {},
        () => "never",
      ),
      idle: new IdleAgents(),
      keeper: undefined,
      scheduled: {} as Scheduled,
    },
    {
      onSession: () => {},
      onState: () => {},
      onRemoved: () => {},
      onCut: () => {},
      onEvent: (_, event) => void logged.push(event),
    },
  );
}

beforeEach(() => {
  home = realpathSync(mkdtempSync(join(tmpdir(), "veynode-global-")));
  writeFileSync(join(home, "server.cjs"), SERVER);
  logged = [];
  start();
});
afterEach(async () => {
  sessions.close();
  await Promise.all(servers.all().map((server) => server.close()));
  rmSync(home, { recursive: true, force: true });
});

const chat = (folder = home) => sessions.get(sessions.createTerminal(undefined, folder).id);
const idOf = ({ session }: BaseSession) => session.id;
const last = <T extends SessionEntry["type"]>(type: T) =>
  logged.findLast((event): event is SessionEvent & Extract<SessionEntry, { type: T }> => event.type === type);

/** Opens the App in a tab of Global. */
async function openBoard(): Promise<{ appId: string; tabId: string }> {
  const { apps, bench } = sessions.global;
  if (servers.all().length === 0)
    servers.add("board", { command: `"${process.execPath}" "${join(home, "server.cjs")}"`, env: {} });
  const appId = await apps.open({ server: "board", tool: "board" });
  return { appId, tabId: bench.open({ id: `app-${appId}`, kind: "app", appId, ...apps.tab(appId) }) };
}

test("an App goes to a chat with what it showed and what its agent is to know, and back", async () => {
  const { global } = sessions;
  const { appId, tabId } = await openBoard();
  const beside = chat();
  global.apps.note(appId, "Three are open", true);
  await sessions.sendTab(idOf(global), tabId, idOf(beside));
  expect([global.bench.all, global.apps.notes]).toEqual([[], []]);
  expect(beside.bench.all).toMatchObject([{ id: tabId, kind: "app", appId, title: "board" }]);
  expect(last("app_result")).toMatchObject({ appId, result: { content: [{ text: "board is done" }] } });
  expect((await beside.apps.view(appId)).view.html).toBe("<p>Board</p>");
  expect(beside.apps.takeNotes().blocks).toMatchObject([{ text: expect.stringContaining("Three are open") }]);

  const { length } = logged;
  await sessions.sendTab(idOf(beside), tabId, idOf(global));
  expect(global.bench.all.map(({ id }) => id)).toEqual([tabId]);
  // It knew the App already.
  expect(logged).toHaveLength(length);
  expect((await global.apps.view(appId)).view.html).toBe("<p>Board</p>");
});

test("an App without an agent asks the person too, and what it may do always is only allowed there", async () => {
  const { global } = sessions;
  const { appId, tabId } = await openBoard();
  const send = (session: BaseSession) => session.apps.call(appId, "send", {}, { pressed: true });
  const asked = async (session: BaseSession) => {
    while (!session.isAsking) await Bun.sleep(1);
    return last("permission")!;
  };
  const sent = send(global);
  const { requestId, options } = await asked(global);
  expect(options.map(({ name }) => name)).toEqual(["Allow", "Always in Tabs", "Decline"]);
  // Elsewhere nobody can answer it, and an agent that uses the computer would wait for that.
  expect([true, false].map((isOpen) => sessions.isAsking(() => isOpen))).toEqual([true, false]);
  global.answer(requestId, { kind: "option", optionId: "always" });
  expect((await sent).content).toEqual([{ type: "text", text: "send is done" }]);
  await send(global);
  expect(global.isAsking).toBe(false);
  // There is no conversation to have the steps.
  expect(last("update")).toBeUndefined();

  const beside = chat();
  await sessions.sendTab(idOf(global), tabId, idOf(beside));
  const again = send(beside).catch((error: Error) => error.message);
  await asked(beside);
  // The question goes with the tab.
  await sessions.sendTab(idOf(beside), tabId, idOf(global));
  expect(await again).toContain("did not allow");
  expect(last("answer")?.answer).toEqual({ kind: "cancelled" });
});

test("an App whose tab was closed asks nothing any more", async () => {
  const { global } = sessions;
  const { appId, tabId } = await openBoard();
  global.bench.close([tabId]);
  await expect(global.apps.call(appId, "send", {}, { pressed: true })).rejects.toThrow("did not allow");
});

test("a file is read where its tab was brought, and no other one there", async () => {
  const { global } = sessions;
  mkdirSync(join(home, "one"));
  mkdirSync(join(home, "other"));
  for (const name of ["a.txt", "b.txt"]) writeFileSync(join(home, "one", name), name);
  const [one, other] = [chat(join(home, "one")), chat(join(home, "other"))];
  const tab = one.openFile("a.txt");
  await sessions.sendTab(idOf(one), tab, idOf(global));
  await sessions.sendTab(idOf(global), tab, idOf(other));
  expect(await other.readFile({ path: join(home, "one", "a.txt") })).toMatchObject({ text: "a.txt" });
  await expect(other.readFile({ path: join(home, "one", "b.txt") })).rejects.toThrow("outside the chat's folder");
  await expect(global.readFile({ path: join(home, "one", "a.txt") })).rejects.toThrow("outside the chat's folder");
  // A tab that only names a file gives nobody the right to it.
  const outside = other.openFile(join(home, "one", "b.txt"));
  await expect(sessions.sendTab(idOf(other), outside, idOf(global))).rejects.toThrow("outside the chat's folder");
  expect(global.bench.all).toEqual([]);
});

test("Global is in no list, and keeps only what its tabs need when the node starts", async () => {
  const [closed, kept] = [await openBoard(), await openBoard()];
  const { global } = sessions;
  global.bench.close([closed.tabId]);
  void global.apps.call(kept.appId, "send", {}, { pressed: true }).catch(() => {});
  while (!global.isAsking) await Bun.sleep(1);
  sessions.close();
  // As after a crash: the question has no answer.
  start();
  const later = sessions.global;
  expect(sessions.list()).toEqual([]);
  expect(idOf(later)).toBe(idOf(global));
  expect(later.bench.all.map(({ id }) => id)).toEqual([kept.tabId]);
  expect(later.isAsking).toBe(false);
  const types = [...later.events.entries()].map((event) => (event.type === "app" ? event.app.id : event.type));
  expect(types).toEqual([kept.appId, "app_result", "permission", "answer"]);
  expect((await later.apps.view(kept.appId)).view.html).toBe("<p>Board</p>");
  expect(readdirSync(join(home, "data", "sessions", idOf(later), "views"))).toHaveLength(1);
});
