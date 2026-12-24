import type { Computer, Method, NodeMessage, Params, Results } from "@veynode/protocol";
import { afterAll, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { KnownAgents } from "../acp/known-agents";
import { Desktop, freePort } from "../bench/desktop";
import { TerminalClient } from "../bench/terminal-client";
import { WebPages } from "../bench/web/pages";
import { McpConfigStore } from "../mcp/config";
import { serve } from "../server";
import { AccountStore } from "../store/account-store";
import { ConfigStore } from "../store/config";
import { FolderIconStore } from "../store/folder-icons";
import { OwnAppStore } from "../store/own-apps";
import { SessionStore } from "../store/session-store";
import { serveGateway } from "./gateway";

const ORIGIN = "http://127.0.0.1:5330";
const port = freePort();
const url = `http://127.0.0.1:${port}`;
const ends: (() => unknown)[] = [];
afterAll(async () => {
  for (const end of ends.toReversed()) await end();
});

function folder(): string {
  const home = mkdtempSync(join(tmpdir(), "veynode-devices-"));
  ends.push(() => rmSync(home, { recursive: true, force: true }));
  return home;
}

function computer() {
  const home = folder();
  const node = serve({
    port: 0,
    key: "",
    origins: [ORIGIN],
    agents: new KnownAgents([], home),
    store: new SessionStore(home),
    folderIcons: new FolderIconStore(home),
    mcpServers: new McpConfigStore(home),
    ownApps: new OwnAppStore(home),
    ownPrograms: { git: ["not-started"] },
    terminals: new TerminalClient(home, []),
    desktop: new Desktop(home, () => undefined),
    web: new WebPages({ home, own: join(home, "electron"), program: "", page: "" }),
    account: new AccountStore(home),
    gateway: url,
    config: new ConfigStore(home),
    // They meet only through the relay.
    peers: { port: 0, addresses: () => [] },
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

test("the computers of an account show each other from anywhere, until one is removed", async () => {
  const gateway = serveGateway({
    ...{ port, host: "127.0.0.1", url, home: folder(), web: undefined },
    ...{ isOpen: true, trustsProxy: false },
  });
  ends.push(gateway.stop);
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
