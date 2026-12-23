import type { Method, NodeMessage, Params, Results } from "@veynode/protocol";
import { afterEach, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { Desktop } from "../bench/desktop";
import { WebPages } from "../bench/web/pages";
import { TerminalClient } from "../bench/terminal-client";
import { McpConfigStore } from "../mcp/config";
import { serve } from "../server";
import { AccountStore } from "../store/account-store";
import { ComputerStore } from "../store/computer-store";
import { ConfigStore } from "../store/config";
import { FolderIconStore } from "../store/folder-icons";
import { OwnAppStore } from "../store/own-apps";
import { SessionStore } from "../store/session-store";

const ORIGIN = "http://127.0.0.1:5330";
const ends: (() => unknown)[] = [];
afterEach(async () => {
  for (const end of ends.splice(0).toReversed()) await end();
});

type Hello = Extract<NodeMessage, { event: "hello" }>;

function computer(home = mkdtempSync(join(tmpdir(), "veynode-computer-"))) {
  let peerPort = 0;
  const node = serve({
    port: 0,
    key: "",
    origins: [ORIGIN],
    agents: [],
    store: new SessionStore(home),
    folderIcons: new FolderIconStore(home),
    mcpServers: new McpConfigStore(home),
    ownApps: new OwnAppStore(home),
    ownPrograms: { git: ["not-started"] },
    terminals: new TerminalClient(home, []),
    desktop: new Desktop(home, () => undefined),
    web: new WebPages({ home: home, own: join(home, "electron"), program: "", page: "" }),
    computers: new ComputerStore(home),
    account: new AccountStore(home, "http://127.0.0.1:1"),
    config: new ConfigStore(home),
    peers: { port: 0, addresses: (port) => [`127.0.0.1:${(peerPort = port)}`] },
  });
  ends.push(() => rmSync(home, { recursive: true, force: true }), node.stop);
  return { home, node, peerPort: () => peerPort };
}

/** A page of this computer, that shows it or another one. */
async function page({ node }: ReturnType<typeof computer>, of?: string) {
  const socket = new WebSocket(`ws://127.0.0.1:${node.port}/link${of ? `?computer=${of}` : ""}`, {
    headers: { origin: ORIGIN },
  } as unknown as string[]);
  ends.push(() => socket.close());
  const messages: NodeMessage[] = [];
  let told = () => {};
  let closed = false;
  socket.onmessage = ({ data }: MessageEvent<string>) => {
    messages.push(JSON.parse(data) as NodeMessage);
    told();
  };
  socket.onclose = () => {
    closed = true;
    told();
  };
  const until = async <T>(find: () => T | undefined | false): Promise<T> => {
    for (;;) {
      const found = find();
      if (found) return found;
      await new Promise<void>((resolve) => (told = resolve));
    }
  };
  let id = 0;
  return {
    hello: () => until(() => messages.find((one): one is Hello => "event" in one && one.event === "hello")),
    /** Whether the last that was said of the others is this. */
    others: (online: boolean[]) =>
      until(() => {
        const last = messages.findLast((one) => "event" in one && (one.event === "computers" || one.event === "hello"));
        const now = last && "computers" in last ? last.computers : [];
        return JSON.stringify(now.map((one) => one.online)) === JSON.stringify(online) && (now[0]?.id ?? "none");
      }),
    closed: () => until(() => closed),
    ask: async <M extends Method>(method: M, params: Params<M>): Promise<Results[M]> => {
      const own = ++id;
      socket.send(JSON.stringify({ id: own, method, params }));
      const answer = await until(() => messages.find((one) => "id" in one && one.id === own));
      if ("error" in answer) throw new Error(answer.error);
      return (answer as unknown as { result: Results[M] }).result;
    },
  };
}

async function joined() {
  const mini = computer();
  const laptop = computer();
  const atMini = await page(mini);
  const atLaptop = await page(laptop);
  await Promise.all([atMini.hello(), atLaptop.hello()]);
  const { code } = await atMini.ask("computer/invite", {});
  const { id } = await atLaptop.ask("computer/join", { code });
  return { mini, laptop, atMini, atLaptop, code, id };
}

test("after a code was used, each computer's pages can show the other one", async () => {
  const { mini, laptop, atMini, atLaptop, id } = await joined();
  expect(await atLaptop.others([true])).toBe(id);
  const back = await atMini.others([true]);
  for (const [from, to, at] of [
    [laptop, id, atMini],
    [mini, back, atLaptop],
  ] as const) {
    const there = await page(from, to);
    expect(await there.hello()).toMatchObject({ computers: [] });
    await there.ask("own_app/set", { app: "git", installed: false });
    // It was done over there.
    const { ownApps } = await (await page(from === laptop ? mini : laptop)).hello();
    expect(ownApps.git).toBe(false);
    // Whom a computer knows is for its own pages.
    await expect(there.ask("computer/invite", {})).rejects.toThrow("Only Veynode on that computer");
    await expect(there.ask("browser/answer", { number: "1", allow: true })).rejects.toThrow("Only Veynode on that");
    await expect(at.ask("folder/list", {})).resolves.toBeTruthy();
  }
});

test("another computer hears the name the person gave this one", async () => {
  const mini = await page(computer());
  const laptop = await page(computer());
  await Promise.all([mini.hello(), laptop.hello()]);
  await mini.ask("config/set", { name: " Studio " });
  const { code } = await mini.ask("computer/invite", {});
  expect(await laptop.ask("computer/join", { code })).toMatchObject({ name: "Studio" });
});

test("a code is good for one computer, and no other way leads in", async () => {
  const { mini, code } = await joined();
  const stranger = await page(computer());
  await stranger.hello();
  await expect(stranger.ask("computer/join", { code })).rejects.toThrow("did not accept");
  await expect(stranger.ask("computer/join", { code: "hello" })).rejects.toThrow("not a code");
  const door = `http://127.0.0.1:${mini.peerPort()}`;
  expect((await fetch(`${door}/link`)).status).toBe(404);
  // A page of the web that found the port.
  expect((await fetch(`${door}/peer`, { headers: { origin: "https://evil.example" } })).status).toBe(404);
});

test("a computer that was started again is connected again, and shows as gone until then", async () => {
  const { laptop, atMini } = await joined();
  await atMini.others([true]);
  await laptop.node.stop();
  await atMini.others([false]);
  const again = await page(computer(laptop.home));
  await again.others([true]);
  await atMini.others([true]);
});

test("two that were joined from both sides find each other again", async () => {
  const { mini, atMini, atLaptop } = await joined();
  await atMini.others([true]);
  await atMini.ask("computer/join", await atLaptop.ask("computer/invite", {}));
  await atMini.others([true]);
  await mini.node.stop();
  await atLaptop.others([false]);
  await (await page(computer(mini.home))).others([true]);
  await atLaptop.others([true]);
});

test("removed on one computer, both forget, and what showed it ends", async () => {
  const { mini, laptop, atMini, atLaptop, id } = await joined();
  const there = await page(laptop, id);
  await there.hello();
  await atMini.ask("computer/remove", { id: await atMini.others([true]) });
  await Promise.all([there.closed(), atMini.others([]), atLaptop.others([])]);
  // Nobody may come any more, so nobody listens.
  await Bun.sleep(0);
  await expect(fetch(`http://127.0.0.1:${mini.peerPort()}/peer`)).rejects.toThrow();
});
