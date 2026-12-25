import type { Computer, Method, NodeMessage, Params, Results, SessionEvent } from "@veynode/protocol";
import { afterAll, beforeAll, expect, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { KnownAgents } from "../acp/known-agents";
import { Desktop, freePort } from "../bench/desktop";
import { TerminalClient } from "../bench/terminal-client";
import { WebPages } from "../bench/web/pages";
import { McpConfigStore } from "../mcp/config";
import { serve, type ServerOptions } from "../server";
import { AccountStore } from "../store/account-store";
import { ConfigStore } from "../store/config";
import { FolderIconStore } from "../store/folder-icons";
import { ScheduledStore } from "../store/scheduled-store";
import { PushStore } from "../store/push-store";
import { SessionStore } from "../store/session-store";
import { serveGateway } from "./gateway";

const ORIGIN = "http://127.0.0.1:5330";
const port = freePort();
const url = `http://127.0.0.1:${port}`;
const ends: (() => unknown)[] = [];

/** Does with Veynode's tools what its prompt says, one call after the other, and those that are `late` after its turn. */
const AGENT = `
import { agent, methods, ndJsonStream, McpOverAcpCaller } from ${JSON.stringify(import.meta.resolve("@agentclientprotocol/sdk/unstable"))};
const caller = new McpOverAcpCaller();
let servers = [];
let stopReason = "end_turn";
agent({ name: "fake" })
  .onNotification(methods.agent.mcp.message, caller.handleNotification)
  .onNotification(methods.agent.session.cancel, () => void (stopReason = "cancelled"))
  .onRequest(methods.agent.initialize, () => ({ protocolVersion: 1, agentCapabilities: { mcpCapabilities: { acp: true } } }))
  .onRequest(methods.agent.session.new, ({ params }) => ((servers = params.mcpServers), { sessionId: "s1" }))
  .onRequest(methods.agent.session.prompt, async ({ params: { sessionId, prompt }, client }) => {
    const call = (name, args) => caller.request(client, servers[0].serverId, "tools/call", { name, arguments: args }, { sessionId, toolCallId: "t1" });
    stopReason = "end_turn";
    for (const [name, args, late] of JSON.parse(prompt[0].text)) {
      if (late) {
        setTimeout(() => call(name, args), 50);
        continue;
      }
      const { result } = await call(name, args);
      const update = { sessionUpdate: "agent_message_chunk", content: { type: "text", text: result.content[0].text + "\\n" } };
      await client.notify(methods.client.session.update, { sessionId, update });
    }
    return { stopReason };
  })
  .connect(ndJsonStream(new WritableStream({ write: (chunk) => void process.stdout.write(chunk) }), Bun.stdin.stream()));
`;
/** Stands for agent-desktop. A click on @s1:e9 never ends. */
const SCREEN = `#!${process.execPath}
if (process.argv[2] === "session") {
  console.log(JSON.stringify({ ok: true, data: { session_id: "s1", name: "veynode", ended_at: null, sessions: [] } }));
  process.exit();
}
const say = (id, result) => console.log(JSON.stringify({ jsonrpc: "2.0", id, result }));
require("node:readline").createInterface({ input: process.stdin }).on("line", (line) => {
  const { id, method, params } = JSON.parse(line);
  if (id === undefined) return;
  if (method === "initialize")
    return say(id, { protocolVersion: params.protocolVersion, capabilities: { tools: {} }, serverInfo: { name: "fake", version: "1" } });
  if (method !== "tools/call") return console.log(JSON.stringify({ jsonrpc: "2.0", id, error: { code: -32601, message: "No" } }));
  if (params.arguments.ref_id === "@s1:e9") return;
  const data =
    params.name === "desktop_permissions"
      ? { accessibility: { state: "granted" }, screen_recording: { state: "granted" } }
      : { disposition: { delivery: "delivered_verified" } };
  say(id, { content: [{ type: "text", text: JSON.stringify({ ok: true, data }) }] });
});
`;
afterAll(async () => {
  for (const end of ends.toReversed()) await end();
});

function folder(): string {
  const home = mkdtempSync(join(tmpdir(), "veynode-devices-"));
  ends.push(() => rmSync(home, { recursive: true, force: true }));
  return home;
}

function computer(more: Partial<ServerOptions> = {}) {
  const home = folder();
  const node = serve({
    port: 0,
    key: "",
    origins: [ORIGIN],
    agents: new KnownAgents([], home),
    store: new SessionStore(home),
    folderIcons: new FolderIconStore(home),
    scheduled: new ScheduledStore(home),
    pushes: new PushStore(home),
    mcpServers: new McpConfigStore(home),
    ownPrograms: { git: ["not-started"] },
    terminals: new TerminalClient(home, []),
    desktop: new Desktop(home, () => undefined),
    web: new WebPages({ home, own: join(home, "electron"), program: "", page: "" }),
    account: new AccountStore(home),
    gateway: url,
    config: new ConfigStore(home),
    // They meet only through the relay.
    peers: { port: 0, addresses: () => [] },
    ...more,
  });
  ends.push(node.stop);
  return node;
}

/** A page of this computer, that shows it or another one. */
function page(node: ReturnType<typeof serve>, of?: string) {
  const socket = new WebSocket(`ws://127.0.0.1:${node.port}/link${of ? `?computer=${of}` : ""}`, {
    headers: { origin: ORIGIN },
  } as unknown as string[]);
  const messages: NodeMessage[] = [];
  let told = () => {};
  socket.onmessage = ({ data }: MessageEvent<string>) => {
    messages.push(JSON.parse(data) as NodeMessage);
    told();
  };
  const closed = new Promise<number>((resolve) => (socket.onclose = ({ code }) => resolve(code)));
  const until = async <T>(find: () => T | undefined): Promise<T> => {
    for (;;) {
      const found = find();
      if (found !== undefined) return found;
      await new Promise<void>((resolve) => (told = resolve));
    }
  };
  let id = 0;
  return {
    closed,
    /** The first message that has this, since the last \`forget\`. */
    heard: <T>(pick: (message: NodeMessage) => T | undefined) =>
      until(() => messages.map(pick).find((one) => one !== undefined)),
    forget: () => void messages.splice(0),
    hello: () => until(() => messages.find((one) => "event" in one && one.event === "hello")),
    /** Once the last that was said of the others is this. */
    others: (is: (computers: Computer[]) => boolean) =>
      until(() => {
        const last = messages.findLast((one) => "computers" in one);
        return last && "computers" in last && is(last.computers) ? last.computers : undefined;
      }),
    ask: async <M extends Method>(method: M, params: Params<M>): Promise<Results[M]> => {
      const own = ++id;
      socket.send(JSON.stringify({ id: own, method, params }));
      const answer = await until(() => messages.find((one) => "id" in one && one.id === own));
      if ("error" in answer) throw new Error(answer.error);
      return (answer as unknown as { result: Results[M] }).result;
    },
  };
}

beforeAll(() => {
  const gateway = serveGateway({
    ...{ port, host: "127.0.0.1", url, home: folder(), web: undefined },
    ...{ isOpen: true, trustsProxy: false },
  });
  ends.push(gateway.stop);
});

test("the computers of an account show each other from anywhere, until one is removed", async () => {
  const [mac, mini] = [computer(), computer()];
  const [atMac, atMini] = [page(mac), page(mini)];
  await Promise.all([atMac.hello(), atMini.hello()]);
  await atMini.ask("config/set", { name: "Mini" });
  await atMac.ask("account/sign_up", { email: "ada@example.com", password: "correct horse battery" });
  const { code } = await atMac.ask("account/login_code", {});
  await atMini.ask("account/join", { code });

  await atMac.others(([one]) => one?.name === "Mini" && one.online);
  await atMini.ask("config/set", { name: "Studio" });
  const [studio] = await atMac.others(([one]) => one?.name === "Studio");
  const there = page(mac, studio!.id);
  expect(await there.hello()).toMatchObject({ config: { name: "Studio" }, computers: [] });
  await there.ask("config/set", { name: "Mini" });
  await atMac.others(([one]) => one?.name === "Mini");
  await expect(there.ask("account/read", {})).rejects.toThrow("Only Veynode on that computer");

  const [{ id }] = (await atMini.others(([one]) => one?.online === true)) as [Computer];
  const back = page(mini, id);
  await back.hello();
  await atMac.ask("account/remove_device", { id: studio!.id });
  expect(await Promise.all([there.closed, back.closed])).toEqual([1013, 1013]);
  await Promise.all([atMac.others((all) => all.length === 0), atMini.others((all) => all.length === 0)]);
  expect(await atMini.ask("account/read", {})).toBeNull();
  expect(await page(mini, id).closed).toBe(1013);

  await atMini.ask("account/join", await atMac.ask("account/login_code", {}));
  await atMac.others(([one]) => one?.online === true);
  await mini.stop();
  await atMac.others(([one]) => one?.online === false);
});

test("an agent uses the apps of another computer once the person allowed it in its chat, until they press Stop there", async () => {
  const [home, away] = [folder(), folder()];
  writeFileSync(join(home, "agent.ts"), AGENT);
  writeFileSync(join(away, "agent-desktop"), SCREEN, { mode: 0o700 });
  const command = () => [process.execPath, join(home, "agent.ts")];
  const mac = computer({ agents: new KnownAgents([{ id: "fake", name: "Fake", command, signIn: "" }], home) });
  const mini = computer({ agentDesktop: join(away, "agent-desktop") });
  const [atMac, atMini] = [page(mac), page(mini)];
  await Promise.all([atMac.hello(), atMini.hello()]);
  await atMini.ask("config/set", { name: "Mini", computerUse: true });
  await atMac.ask("account/sign_up", { email: "grace@example.com", password: "correct horse battery" });
  await atMini.ask("account/join", await atMac.ask("account/login_code", {}));
  await atMac.others(([one]) => one?.name === "Mini" && one.online);

  const { id: sessionId } = await atMac.ask("session/create", { agent: "fake", config: {} });
  await atMac.ask("session/open", { sessionId, after: 0 });
  const entry = <T>(pick: (one: SessionEvent) => T | undefined) =>
    atMac.heard((message) =>
      "event" in message && message.event === "log"
        ? message.entries.map(pick).find((one) => one !== undefined)
        : undefined,
    );
  const said = (words: string) =>
    entry((one) => (one.type === "update" && JSON.stringify(one.update).includes(words) ? true : undefined));
  const ended = () => entry((one) => (one.type === "turn_end" ? one.stopReason : undefined));
  const using = (is: boolean) =>
    atMini.heard((one) =>
      "event" in one && one.event === "computer_use" && (one.using !== null) === is ? true : undefined,
    );
  const click = (ref: string, ...late: true[]) => ["computer_click", { ref, computer: "Mini" }, ...late];
  const prompt = async (...calls: unknown[]) => {
    for (const { forget } of [atMac, atMini]) forget();
    await atMac.ask("session/prompt", {
      sessionId,
      id: crypto.randomUUID(),
      prompt: [{ type: "text", text: JSON.stringify(calls) }],
    });
  };
  const allow = async () => {
    const { requestId, toolCall } = await entry((one) => (one.type === "permission" ? one : undefined));
    expect(JSON.stringify(toolCall)).toContain("Use Mini");
    await atMac.ask("session/answer", { sessionId, requestId, answer: { kind: "option", optionId: "always" } });
  };

  await prompt(["computer_list", {}], click("@s1:e1"), click("@s1:e9"));
  await said("Mini");
  await allow();
  await said("Done");
  await using(true);
  await atMini.ask("computer_use/stop", {});
  expect(await ended()).toBe("cancelled");
  await using(false);

  // The person is asked again, and Stop also ends what the agent goes on with when its turn is over.
  await prompt(click("@s1:e1"), click("@s1:e1", true));
  await allow();
  expect(await ended()).toBe("end_turn");
  atMini.forget();
  await using(true);
  atMini.forget();
  await atMac.ask("session/cancel", { sessionId });
  await using(false);
});

test("a computer that is only controlled is used by the others, and uses and hears of none of them", async () => {
  const [mac, mini] = [computer(), computer()];
  const [atMac, atMini] = [page(mac), page(mini)];
  await Promise.all([atMac.hello(), atMini.hello()]);
  await atMini.ask("config/set", { name: "Mini" });
  await atMac.ask("account/sign_up", { email: "joan@example.com", password: "correct horse battery" });
  await atMini.ask("account/join", await atMac.ask("account/controlled_code", {}));

  const [there] = await atMac.others(([one]) => one?.name === "Mini" && one.online);
  expect(await page(mac, there!.id).hello()).toMatchObject({ config: { name: "Mini" } });
  const { here } = (await atMac.ask("account/read", {}))!;
  expect(await page(mini, here).closed).toBe(1013);
  expect(await atMini.others(() => true)).toEqual([]);

  await atMini.ask("account/sign_out", {});
  await atMac.others((all) => all.length === 0);
});
