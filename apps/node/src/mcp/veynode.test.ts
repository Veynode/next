import { expect, test } from "bun:test";
import type { BenchTab, McpServerConfig, SecretPlace, Takeover } from "@veynode/protocol";
import { z } from "zod";

import { Bench } from "../bench";
import { Hidden } from "../bench/hidden";
import type { WebPages } from "../bench/web/pages";
import { Consent } from "./consent";
import type { Office } from "./letter-tools";
import type { House } from "./person-tools";
import type { Market } from "./marketplace-tools";
import type { AllRunning } from "./running-tools";
import { McpServer } from "./server";
import { define } from "./tool";
import { veynodeServer } from "./veynode";

// A computer with a desktop: on Linux it has one by this name.
process.env.DISPLAY ||= ":0";

function setup({ onlyReads = false, isWhole = false, output = undefined as string | undefined } = {}) {
  const tabs: BenchTab[] = [
    { id: "t1", kind: "terminal", title: "Terminal", ended: false },
    { id: "c1", kind: "chat", title: "Why?", sessionId: "s2" },
  ];
  const bench = new Bench(tabs, () => {});
  const typed: (string | undefined)[] = [];
  const handed: Takeover[] = [];
  const offered: [string, McpServerConfig][] = [];
  const restarted: string[] = [];
  const places: SecretPlace[] = [];
  const hidden = new Hidden();
  const asks = (tab: string) => Promise.resolve(tab === "t1" ? { askedAt: 7, lines: "Password:" } : undefined);
  const add = (_?: string, command?: string) => {
    typed.push(command);
    return bench.open({ ...tabs[0]!, id: "t2" });
  };
  const server = veynodeServer({
    bench,
    terminals: {
      add,
      read: () => Promise.resolve(output),
      asks,
      enter: () => Promise.resolve(),
      enterInto: () => Promise.resolve("t2"),
      mustTakeSecrets: () => Promise.resolve(),
    },
    servers: {
      own: () => {
        throw new Error("This App is not installed");
      },
      all: () => [
        new McpServer("dice", { command: "node /dice.js --token made-up", env: { KEY: "secret" } }, () => {}),
      ],
      mustBeFree: (name) => {
        if (name === "dice") throw new Error("There is already a server called dice");
      },
      restart: (name) => {
        restarted.push(name);
        return Promise.resolve([{ name: "roll", inputSchema: { type: "object" } }]);
      },
    },
    pages: {
      ...{
        web: {
          isClosed: (host: string) => host === "bank.example",
          ...(isWhole && { agentBrowser: {}, film: () => {}, develop: () => {} }),
        } as unknown as WebPages,
        cwd: "/",
        ...(isWhole && { keep: () => "" }),
        isVeynode: () => false,
        isTaken: () => false,
        consent: new Consent(),
        pointer: { name: "Agent" },
      },
      ask: () => Promise.resolve("no"),
    },
    onlyReads,
    nameOf: () => undefined,
    readChat: (id) => Promise.resolve(id),
    hidden,
    ...(!onlyReads && {
      askSecret: { folder: "/", show: (_: object, { place }: { place: SecretPlace }) => places.push(place) },
      handOver: (takeover: Takeover) => handed.push(takeover),
      offerServer: (name: string, config: McpServerConfig) => offered.push([name, config]),
    }),
    // What they do is tested elsewhere.
    ...(isWhole && {
      house: { all: {} as House, own: "s1", running: {} as AllRunning, market: {} as Market },
      office: {} as Office,
      computer: [define({ name: "a", title: "A", description: "", reads: true, input: z.object({}), run: () => "" })],
    }),
  });
  const call = async (name: string, args = {}) => {
    const { content, isError = false } = await server.call(name, args);
    return { text: content[0]?.type === "text" ? content[0].text : "", isError };
  };
  return { bench, server, call, typed, handed, offered, restarted, places, hidden };
}

test("of a site that is kept from agents a tab says only where it is, and one without an address is told too", async () => {
  const { bench, call } = setup();
  for (const url of ["https://bank.example/ann", "blob:https://bank.example/1", undefined]) bench.openWeb(url);
  const tabs = JSON.parse((await call("list_tabs")).text) as { kind: string; title: string }[];
  expect(tabs.filter(({ kind }) => kind === "web").map(({ title }) => title)).toEqual([
    "bank.example",
    "bank.example",
    "",
  ]);
});

test("an agent opens and closes tabs, but not the person's side chats", async () => {
  const { bench, call } = setup();
  expect(JSON.parse((await call("open_tab", { kind: "terminal" })).text)).toMatchObject({ id: "t2", kind: "terminal" });
  await call("open_tab", { kind: "details" });
  await call("open_tab", { kind: "details" });
  // The person's own way there finds the same one.
  await call("open_tab", { kind: "desktop" });
  expect(await call("close_tab", { tab: "t1" })).toEqual({ text: "Closed", isError: false });
  expect(JSON.parse((await call("list_tabs")).text)).toMatchObject([
    ...[{ id: "c1" }, { id: "t2" }, { id: "details" }],
    { id: "desktop", kind: "desktop" },
  ]);
  for (const [name, args] of [
    ["close_tab", { tab: "c1" }],
    ["close_tab", { tab: "t1" }],
    ["open_tab", { kind: "git" }],
    ["open_tab", { kind: "chat" }],
    ["open_page", {}],
    ["read_terminal", {}],
  ] as const)
    expect(await call(name, args)).toMatchObject({ isError: true });
  expect(await call("open_tab", { kind: "web" })).toMatchObject({ text: expect.stringContaining("open_page") });
  expect(bench.state.tabs).toHaveLength(4);
  bench.end();
});

test("all that an agent is told arrives, where Claude Code cuts it off after 4,096 characters", () => {
  const { instructions } = setup({ isWhole: true }).server;
  // The last part of them.
  expect(instructions).toContain("add_agent");
  expect(instructions.length).toBeLessThan(4096);
});

test("a side chat's agent only looks", async () => {
  const { bench, server, call } = setup({ onlyReads: true });
  expect(server.tools.map(({ name }) => name)).toEqual([
    ...["list_tabs", "read_terminal", "read_chat", "read_page", "screenshot_page", "read_console", "show_result"],
  ]);
  expect(await call("close_tab", { tab: "t1" })).toMatchObject({ isError: true });
  expect(bench.state.tabs).toHaveLength(2);
});

test("the person is offered a command that is one line they can read", async () => {
  const { bench, call, typed, handed } = setup();
  const hidden = [0x0a, 0x0d, 0x202e, 0x200b, 0x2028].map((code) => `sudo ls${String.fromCodePoint(code)}ls`);
  for (const command of [...hidden, "  "])
    expect(await call("offer_command", { task: "List", command })).toMatchObject({ isError: true });
  expect([bench.state.tabs.length, handed]).toEqual([2, []]);
  await call("offer_command", { task: "Start nginx", command: "sudo brew services start nginx" });
  expect(typed).toEqual(["sudo brew services start nginx"]);
  const terminal = { tabId: "t2", title: "Terminal", command: "sudo brew services start nginx" };
  expect(handed).toMatchObject([{ task: "Start nginx", terminal }]);
});

test("the person does by hand what is on the screen, in a page or in a terminal, and nothing is left out in silence", async () => {
  const { bench, call, handed } = setup();
  const said = { task: "Enter your password", reason: "It is yours", until: "It is installed" };
  // As it was before there was offer_command.
  const { text, isError } = await call("hand_over", { ...said, place: "terminal", command: "sudo ls" });
  expect([isError, text]).toEqual([true, expect.stringContaining("command")]);
  expect(await call("hand_over", { ...said, tab: "c1" })).toMatchObject({ isError: true });
  expect(handed).toEqual([]);
  // The person reads where a page is, and that is not the agent's to say.
  const page = bench.open({ id: "w1", kind: "web", url: "https://shop.example/login?next=/", title: "bank.example" });
  for (const tab of [undefined, "t1", page]) await call("hand_over", { ...said, tab });
  expect(handed).toEqual([
    said,
    { ...said, terminal: { tabId: "t1", title: "Terminal" } },
    { ...said, web: { tabId: "w1", site: "shop.example" } },
  ]);
});

test("a secret has one place, which the person can read, and a terminal has to wait for it", async () => {
  const { bench, call, places } = setup();
  const ask = (where: object) => call("ask_secret", { what: "Password", reason: "To install it", ...where });
  bench.open({ id: "t3", kind: "terminal", title: "Terminal 2", ended: false });
  for (const where of [
    {},
    { tab: "t1", command: "sudo ls" },
    { command: "sudo ls\nls" },
    { command: `sudo ls${String.fromCodePoint(0x202e)}` },
    { tab: "t3" },
    { tab: "gone" },
    { ref: "@s1:e1" },
    { file: ".env" },
    { file: ".env", variable: "A=1\nB" },
  ])
    expect(await ask(where)).toMatchObject({ isError: true });
  expect(places).toEqual([]);
  await ask({ tab: "t1" });
  await ask({ command: "sudo ls" });
  expect(places).toEqual([
    { kind: "terminal", tabId: "t1", title: "Terminal", asks: "Password:" },
    { kind: "command", command: "sudo ls" },
  ]);
});

test("no tool answers with a secret that was given, whatever a terminal prints", async () => {
  const { call, hidden } = setup({ output: "Password: made-up\r\nWelcome" });
  hidden.add("made-up");
  expect((await call("read_terminal", { tab: "t1" })).text).toBe("Password: [hidden]\nWelcome");
});

test("the person is asked for a new server they can read, and not again for one they have", async () => {
  const { call, offered, restarted } = setup();
  const add = (name: string, server: string) => call("add_server", { name, server });
  for (const [name, server] of [
    ["cards", `node /cards.js${String.fromCodePoint(0x202e)}`],
    ["cards", "node /cards.js\nnode /other.js"],
    ["cards", "https://"],
    ["no/name", "node /cards.js"],
    // Another program under a name the person knows.
    ["dice", "node /other.js"],
  ] as const)
    expect(await add(name, server)).toMatchObject({ isError: true });
  expect([offered, restarted]).toEqual([[], []]);

  await add("cards", "node /cards.js");
  await add("shop", `https://sh${String.fromCodePoint(0x43e)}p.example/mcp`);
  expect(offered).toEqual([
    ["cards", { command: "node /cards.js", env: {} }],
    ["shop", { url: "https://xn--shp-ted.example/mcp", headers: {} }],
  ]);
  const { text } = await add("dice", "node /dice.js --token made-up");
  expect(text).toContain("roll");
  expect(text).not.toContain("secret");
  // As the agent has read it.
  await add("dice", "node /dice.js --token (hidden)");
  expect([offered.length, restarted]).toEqual([2, ["dice", "dice"]]);
});

test("a terminal is read from its end", async () => {
  const { call } = setup({ output: "one\r\ntwo\r\nthree\r\n" });
  expect((await call("read_terminal", { tab: "t1", lines: 2 })).text).toBe("(The last 2 of 3 lines)\ntwo\nthree");
  expect((await setup().call("read_terminal", { tab: "t1" })).text).toContain("Nothing yet");
});
