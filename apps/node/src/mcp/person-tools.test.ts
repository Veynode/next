import { type Config, defaultConfig, type LaterPrompt, type Session, type ScheduledTask } from "@veynode/protocol";
import { expect, test } from "bun:test";

import { Consent } from "./consent";
import { type House, houseTools } from "./person-tools";
import { runTool } from "./tool";

const DAY = 24 * 3600_000;
const DIED = "node /dice.js --token S3CRET is not there";

function setup(answer = "once", shownOn = 1) {
  const chat = (id: string, days: number, more: Partial<Session> = {}): Session => ({
    ...{ id, agent: "claude", cwd: "/shop", title: `Chat ${id}`, status: "idle", createdAt: 0 },
    ...{ updatedAt: Date.now() - days * DAY, ...more },
  });
  let chats = [
    chat("own", 0, { status: "running" }),
    chat("old", 40),
    chat("new", 1, { cwd: "/Users/me/web" }),
    chat("busy", 50, { status: "running" }),
    chat("side", 60, { parentSessionId: "old" }),
    chat("away", 70, { archivedAt: 1 }),
  ];
  let config: Config = {
    ...defaultConfig,
    computerUse: false,
    web: { engine: "auto", closedToAgents: ["bank.example"] },
  };
  const [did, asked]: [string[], string[]] = [[], []];
  const waiting: LaterPrompt[] = [];
  let tasks: ScheduledTask[] = [];
  const installing = Promise.withResolvers<void>();
  const house: House = {
    chats: {
      list: () => chats,
      archive: (id, archived) => {
        if (id === "busy") throw new Error("still working");
        did.push(`${archived ? "archive" : "unarchive"} ${id}`);
      },
      rename: (id, title) => void did.push(`rename ${id} ${title}`),
      remove: (id) => {
        did.push(`remove ${id}`);
        chats = chats.filter((one) => one.id !== id);
      },
      pin: () => {},
    },
    later: {
      all: () => waiting,
      add: (text, at) => void waiting.push({ id: "w1", content: [{ type: "text", text }], at }),
      take: () => waiting.pop() !== undefined,
    },
    appear: () => shownOn,
    config: {
      get: () => config,
      set: ({ web, terminal, computerUse }) => {
        did.push("set");
        config = {
          ...config,
          ...(computerUse !== undefined && { computerUse }),
          web: { ...config.web, ...web },
          terminal: { ...config.terminal, ...terminal },
        } as Config;
      },
    },
    servers: {
      list: () => [
        {
          ...{ name: "dice", target: "node /dice.js --token S3CRET", pairs: [], switchedOff: true },
          ...{ status: "failed", error: DIED },
        },
      ],
      switch: (name, on) => void did.push(`switch ${name} ${on}`),
    },
    agents: {
      installed: () => [{ id: "claude", name: "Claude Code" }],
      builtIn: () => [
        { id: "claude", name: "Claude Code", isHere: true, install: "get claude" },
        { id: "codex", name: "Codex", isHere: false, install: "get codex" },
      ],
      store: () =>
        Promise.resolve([{ id: "gemini", name: "Gemini CLI", by: "Google", version: "2", canInstall: true }]),
      isInstalling: (id) => did.includes(`install ${id}`),
      install: (id) => {
        if (!did.includes(`install ${id}`)) did.push(`install ${id}`);
        return installing.promise;
      },
    },
    web: { engines: { found: [], own: { isInstalled: false } } } as unknown as House["web"],
    consent: new Consent(),
    here: { agent: "claude", folder: "/shop" },
    scheduled: {
      all: () => tasks,
      set: (task, id) => {
        if (id !== undefined) tasks = tasks.map((one) => (one.id === id ? { ...one, ...task } : one));
        did.push(`schedule ${JSON.stringify([task.name, task.when, task.cwd, task.agent, task.changes])}`);
        return "t1";
      },
      remove: () => {},
      pause: (id, paused) => void did.push(`${paused ? "pause" : "resume"} ${id}`),
      run: (id) => void did.push(`run ${id}`),
      resultOf: (_, run) => `All of ${run}`,
    },
    ask: (title, text) => {
      asked.push(`${title}: ${text}`);
      return Promise.resolve(answer);
    },
  };
  const tools = houseTools(house, "own");
  const call = async (name: string, args = {}) => {
    const { content, isError = false } = await runTool(tools, name, args);
    return { text: content[0]?.type === "text" ? content[0].text : "", isError };
  };
  const task = (one: ScheduledTask) => ((tasks = [one]), () => tasks[0]!);
  return {
    call,
    did,
    asked,
    waiting,
    installing,
    agents: house.agents,
    consent: house.consent,
    task,
    config: () => config,
  };
}

test("lists the chats nobody used for long, without side chats and archived ones", async () => {
  const { call } = setup();
  const { text } = await call("list_chats", { unused_days: 30, words: "shop CLAUDE" });
  expect((JSON.parse(text) as { chats: { id: string }[] }).chats.map(({ id }) => id)).toEqual(["old", "busy"]);
});

test("finds a chat by its folder as the list gives it, with the home folder", async () => {
  const { call } = setup();
  const { text } = await call("list_chats", { words: "/Users/me/web" });
  expect((JSON.parse(text) as { chats: { id: string }[] }).chats.map(({ id }) => id)).toEqual(["new"]);
});

test("archives without a question, and says which it could not", async () => {
  const { call, did, asked } = setup();
  const { text } = await call("archive_chats", { chats: ["old", "busy"] });
  expect(text).toStartWith("Done for 1 of 2\n“Chat busy”");
  expect([did, asked]).toEqual([["archive old"], []]);
});

test("deletes only what the person has read the titles of, and never its own chat", async () => {
  const yes = setup();
  expect((await yes.call("delete_chats", { chats: ["old", "own"] })).isError).toBe(true);
  expect(yes.asked).toEqual([]);
  await yes.call("delete_chats", { chats: ["old", "new"] });
  expect(yes.asked[0]).toContain("“Chat old”, “Chat new”");
  expect(yes.did).toEqual(["remove old", "remove new"]);

  const no = setup("no");
  expect((await no.call("delete_chats", { chats: ["old"] })).isError).toBe(true);
  expect(no.did).toEqual([]);
});

test("the settings do not say what signs a server in", async () => {
  const { text } = await setup().call("read_settings");
  expect((JSON.parse(text) as { servers: object[] }).servers).toMatchObject([
    { target: "node /dice.js --token (hidden)", error: "node /dice.js --token (hidden) is not there" },
  ]);
});

test("asks only for a setting that lets agents do more", async () => {
  const free = setup("no");
  await free.call("change_settings", {
    terminal: { fontSize: 16 },
    web: { closedToAgents: ["https://Bank.example", "mail.example"] },
  });
  expect([free.asked, free.config().terminal.fontSize]).toEqual([[], 16]);
  expect(free.config().web.closedToAgents).toEqual(["bank.example", "mail.example"]);

  for (const more of [{ computerUse: true }, { web: { closedToAgents: [] } }, { servers: { dice: true } }]) {
    const { call, asked, did } = setup("no");
    expect((await call("change_settings", { ...more, terminal: { fontSize: 16 } })).isError).toBe(true);
    expect([asked.length, did]).toEqual([1, []]);
  }
});

test("does not say that it changed a setting it does not know", async () => {
  for (const wrong of [{ autoUpdates: false }, { terminal: { size: 16 } }, { web: { home: "x" } }]) {
    const { call, did } = setup();
    expect((await call("change_settings", wrong)).isError).toBe(true);
    expect(did).toEqual([]);
  }
});

test("an agent that Veynode knows by itself is here, or comes with the command its maker has for it", async () => {
  const { call, asked, did, installing } = setup();
  expect((await call("install_agent", { agent: "claude code" })).text).toBe("Claude Code is here already");
  expect((await call("install_agent", { agent: "cod" })).text).toBe(
    "Which of these: Claude Code (claude), Codex (codex)",
  );
  expect((await call("install_agent", { agent: "what" })).text).toContain("Codex (codex), Gemini CLI (gemini)");
  expect(asked).toEqual([]);
  installing.resolve();
  expect((await call("install_agent", { agent: "codex" })).text).toStartWith("Codex is installed");
  expect([asked, did]).toEqual([["Install Codex: With the command of its maker: get codex"], ["install codex"]]);
});

test("installs an agent once, after the person said yes", async () => {
  const { call, asked, did, installing } = setup();
  expect((await call("install_agent", { agent: "google gemini" })).text).toBe("Which of these: Gemini CLI (gemini)");
  const first = call("install_agent", { agent: "Gemini CLI" });
  while (did.length === 0) await Promise.resolve();
  const second = call("install_agent", { agent: "gemini" });
  installing.resolve();
  expect((await Promise.all([first, second])).map(({ isError }) => isError)).toEqual([false, false]);
  expect([asked.length, did]).toEqual([1, ["install gemini"]]);
});

test("an agent that the person is installing already is waited for without a question", async () => {
  const { call, asked, agents, installing } = setup();
  void agents.install("gemini");
  const waits = call("install_agent", { agent: "gemini" });
  installing.resolve();
  expect((await waits).text).toStartWith("Gemini CLI is installed");
  expect(asked).toEqual([]);
});

test("a message for later waits for a time to come, in the time of this computer", async () => {
  const { call, waiting, asked } = setup();
  for (const wrong of [
    { at: "2020-01-01T09:00" },
    { at: "2099-01-01" },
    { at: "tomorrow" },
    {},
    { at: "x", in_minutes: 5 },
  ])
    expect((await call("send_later", { message: "Go on", ...wrong })).isError).toBe(true);
  expect([asked, waiting]).toEqual([[], []]);

  const day = new Date(Date.now() + 2 * DAY);
  const at = `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, "0")}-${String(day.getDate()).padStart(2, "0")}T09:00`;
  await call("send_later", { message: "Go on", at });
  expect(waiting[0]?.at).toBe(day.setHours(9, 0, 0, 0));
  await call("send_later", { cancel: "w1" });
  expect([waiting.length, asked.length]).toEqual([0, 2]);
});

test("schedules a task as the person reads it, and nothing without their yes", async () => {
  const tests = { task: "Run the tests", name: "Tests", repeat: "weekdays", time: "08:30" };
  const no = setup("no");
  expect((await no.call("schedule_task", tests)).isError).toBe(true);
  expect(no.asked[0]).toStartWith("Schedule Tests: Weekdays at 08:30, with Claude Code in /shop. It asks before");
  const yes = setup();
  await yes.call("schedule_task", tests);
  expect(yes.did).toEqual([
    `schedule ${JSON.stringify(["Tests", { kind: "daily", days: [1, 2, 3, 4, 5], time: "08:30" }, "/shop", "claude", "ask"])}`,
  ]);
  expect((await yes.call("schedule_task", { ...tests, time: "8.30" })).isError).toBe(true);
  expect((await yes.call("schedule_task", { ...tests, agent: "nobody" })).isError).toBe(true);
  expect(yes.did).toHaveLength(1);
});

test("changes of a task only what is said, and nothing without their yes", async () => {
  const before: ScheduledTask = {
    ...{ id: "t1", name: "Tests", text: "Run the tests", agent: "claude", cwd: "/cart", changes: "never" },
    ...{ when: { kind: "daily", days: [1, 3], time: "08:30" }, zone: "Asia/Tokyo" },
    ...{ createdAt: 1, allowed: [], runs: [] },
  };
  const no = setup("no");
  const kept = no.task(before);
  expect((await no.call("schedule_task", { change: "t1", time: "08:00" })).isError).toBe(true);
  expect(no.asked[0]).toStartWith("Change the task Tests: ");
  expect(kept()).toEqual(before);

  const { call, task } = setup();
  const now = task(before);
  await call("schedule_task", { change: "t1", task: "Run them all" });
  expect(now()).toEqual({ ...before, text: "Run them all" });
  await call("schedule_task", { change: "t1", time: "08:00" });
  expect(now()).toMatchObject({ when: { days: [1, 3], time: "08:00" }, cwd: "/cart", changes: "never" });
  await call("schedule_task", { change: "t1", day: "friday" });
  expect(now().when).toEqual({ kind: "daily", days: [5], time: "08:00" });
  await call("schedule_task", { change: "t1", date: "2030-01-31" });
  expect(now().when).toEqual({ kind: "once", date: "2030-01-31", time: "08:00" });
  expect((await call("schedule_task", { change: "t2", time: "09:00" })).isError).toBe(true);
});

test("a task rests at once, but begins only after a yes, and its last whole result can be read", async () => {
  const { call, did, asked, task } = setup("no");
  task({
    ...{ id: "t1", name: "Tests", text: "Run the tests", agent: "claude", changes: "never" },
    ...{ when: { kind: "daily", days: [1], time: "08:30" }, zone: "Asia/Tokyo", createdAt: 1, allowed: [] },
    runs: [
      { id: "r2", at: 2, state: "running" },
      { id: "r1", at: 1, state: "done" },
    ],
  });
  await call("schedule_task", { pause: "t1" });
  expect([did, asked]).toEqual([["pause t1"], []]);
  for (const how of ["run", "resume"]) expect((await call("schedule_task", { [how]: "t1" })).isError).toBe(true);
  expect([did.length, asked.length]).toEqual([1, 2]);
  expect((await call("schedule_task", { result: "t1" })).text).toEndWith("All of r1");
  expect((await call("schedule_task", { run: "t1", pause: "t1" })).isError).toBe(true);
});

test("says when no device was there to look different", async () => {
  expect((await setup("once", 0).call("change_settings", { appearance: { theme: "dark" } })).isError).toBe(true);
  expect((await setup().call("change_settings", { appearance: { theme: "dark" } })).text).toBe("Changed");
});

test("while the person lets the agent do all, what is for later is not asked, but what deletes, installs or allows more is", async () => {
  const { call, did, asked, waiting, consent } = setup("no");
  consent.isBypassed = () => true;
  await call("send_later", { message: "Go on", in_minutes: 5 });
  await call("schedule_task", { task: "Look at the tests", name: "Tests", changes: "allowed" });
  expect([waiting.length, did.length, asked]).toEqual([1, 1, []]);
  await call("delete_chats", { chats: ["old"] });
  await call("install_agent", { agent: "gemini" });
  await call("change_settings", { computerUse: true });
  expect([did.length, asked.length]).toEqual([1, 3]);
});
