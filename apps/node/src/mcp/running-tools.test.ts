import { expect, test } from "bun:test";

import { Consent } from "./consent";
import { type BesideChat, runningTools, TABS_PAGE } from "./running-tools";
import { runTool } from "./tool";

function setup(answer = "once") {
  const task = { id: "b1", title: "bun run dev", kind: "command" as const, canStop: true };
  const all: BesideChat[] = [
    { chat: "own", title: "Mine", tasks: [], tabs: [{ id: "t1", kind: "terminal", title: "zsh", ended: false }] },
    {
      ...{ chat: "other", title: "Shop", tasks: [task, { ...task, id: "b2", canStop: false }] },
      tabs: [{ id: "c1", kind: "chat", title: "Why?", sessionId: "s2" }],
    },
    { chat: TABS_PAGE, title: "", tasks: [], tabs: [{ id: "w1", kind: "web", url: "https://bank.example/ann" }] },
    { chat: "quiet", title: "Quiet", tasks: [], tabs: [] },
  ];
  const [did, asked]: [string[], string[]] = [[], []];
  const tools = runningTools({
    running: {
      all: () => all,
      stopTask: (chat, id) => Promise.resolve(void did.push(`stop ${chat} ${id}`)),
      close: (chat, tabs) => void did.push(`close ${chat} ${tabs.join()}`),
      send: (chat, tab, to) => Promise.resolve(`${did.push(`send ${chat} ${tab} ${to}`)}`),
    },
    told: ({ id, kind }) => ({ id, kind, title: `The ${kind}` }),
    own: "own",
    consent: new Consent(),
    ask: (title, text) => {
      asked.push(`${title}: ${text}`);
      return Promise.resolve(answer);
    },
  });
  const call = async (name: string, args = {}) => {
    const { content, isError = false } = await runTool(tools, name, args);
    return { text: content[0]?.type === "text" ? content[0].text : "", isError };
  };
  return { call, did, asked };
}

test("tells what runs by chat, and of a page only what agents may know", async () => {
  const { text } = await setup().call("list_running");
  expect((JSON.parse(text) as { chat: string }[]).map(({ chat }) => chat)).toEqual(["own", "other", TABS_PAGE]);
  expect(text).not.toContain("bank.example");
});

test("stops what the person has read the names of, all of it or nothing", async () => {
  const { call, did, asked } = setup();
  for (const wrong of [{ tasks: ["b1", "b2"] }, { tasks: ["b1", "gone"] }, { tasks: ["b1"], tabs: ["c1"] }, {}])
    expect((await call("stop_running", { chat: "other", ...wrong })).isError).toBe(true);
  expect([did, asked]).toEqual([[], []]);
  await call("stop_running", { chat: "other", tasks: ["b1"] });
  await call("stop_running", { chat: TABS_PAGE, tabs: ["w1"] });
  expect(asked.map((one) => one.split(". ")[0])).toEqual(["Stop “bun run dev”: In “Shop”", "Close The web: In Tabs"]);
  expect(did).toEqual(["stop other b1", `close ${TABS_PAGE} w1`]);
});

test("a tab of another place comes to an agent only when the person says so", async () => {
  const { call, did, asked } = setup("no");
  await call("move_tab", { tab: "t1", to: TABS_PAGE });
  expect([did, asked]).toEqual([[`send own t1 ${TABS_PAGE}`], []]);
  expect((await call("move_tab", { tab: "w1", from: TABS_PAGE })).isError).toBe(true);
  expect([did.length, asked.length]).toEqual([1, 1]);
});
