import { afterEach, beforeEach, expect, jest, test } from "bun:test";
import type { ComputerUse } from "@veynode/protocol";
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { Computer, type OwnUser } from "./computer";
import { computerTools, secretField, treeOf } from "./computer-tools";
import { ForOthers } from "./for-others";
import type { OtherComputer } from "./other-computer";
import { Screens } from "./screens";
import { runTool } from "./tool";

/** Answers as agent-desktop does, with what it was asked. In `denied` is what macOS does not allow. */
const PROGRAM = `#!${process.execPath}
const { appendFileSync, copyFileSync, existsSync, readFileSync, writeFileSync } = require("node:fs");
if (process.argv[2] === "session") {
  const kept = __dirname + "/sessions";
  if (process.argv[3] === "start") appendFileSync(kept, "kept");
  const session = { session_id: "s1", name: "veynode", ended_at: null };
  const sessions = existsSync(kept) ? [{ session_id: "s0", name: "other" }, session] : [];
  console.log(JSON.stringify({ ok: true, data: process.argv[3] === "start" ? session : { sessions } }));
  process.exit();
}
const state = (name) => ({ state: existsSync(__dirname + "/denied-" + name) ? "denied" : "granted" });
const say = (id, result) => console.log(JSON.stringify({ jsonrpc: "2.0", id, result }));
require("node:readline").createInterface({ input: process.stdin }).on("line", (line) => {
  const { id, method, params } = JSON.parse(line);
  if (id === undefined) return;
  if (method === "initialize")
    return say(id, { protocolVersion: params.protocolVersion, capabilities: { tools: {} }, serverInfo: { name: "fake", version: "1" } });
  if (method !== "tools/call") return console.log(JSON.stringify({ jsonrpc: "2.0", id, error: { code: -32601, message: "No" } }));
  const { name, arguments: args } = params;
  if (name === "desktop_clipboard_set")
    writeFileSync(__dirname + "/copied", args.text + (process.argv.includes("--headed") ? " --headed" : ""));
  if (name === "desktop_screenshot") copyFileSync(__dirname + "/picture.png", args.output_path);
  if (name === "desktop_mouse_click") appendFileSync(__dirname + "/clicked", args.window_id + " " + args.window_xy + "\\n");
  if (name === "desktop_set_value") appendFileSync(__dirname + "/set", args.value);
  if (name.startsWith("desktop_cursor_overlay_") || name === "desktop_click" || name === "desktop_scroll_to")
    appendFileSync(__dirname + "/screen", [name.split("_").at(-1), args.label, args.accent, name === "desktop_scroll_to" && args.ref_id].filter(Boolean).join(" ") + "\\n");
  if (name === "desktop_batch") {
    const entries = JSON.parse(args.commands_json);
    appendFileSync(__dirname + "/batch", args.commands_json);
    // What is typed there is where the browser is from then on.
    for (const { command, args } of entries) if (command === "set-value") writeFileSync(__dirname + "/address", args.value);
    if (entries[0].args.ref_id === "@s1:e9") return;
    const bad = entries.findIndex(({ args }) => args.ref_id === "@s1:e8");
    const results = entries.slice(0, bad < 0 ? undefined : bad + 1).map((_, i) =>
      i === bad ? { ok: false, error: { code: "STALE_REF" } } : { ok: true, data: { disposition: { delivery: "delivered_verified" } } });
    return say(id, { content: [{ type: "text", text: JSON.stringify({ ok: true, data: { results } }) }] });
  }
  // This one never ends by itself.
  if (args.ref_id === "@s1:e9") return;
  // These are not done in a short time: one is known not to be, the other not.
  const busy = { "@s1:e7": "not_delivered", "@s1:e8": "delivery_uncertain" }[args.ref_id];
  if (busy && args.timeout_ms)
    return say(id, { content: [{ type: "text", text: JSON.stringify({ ok: false, error: { code: "TIMEOUT", disposition: { delivery: busy } } }) }] });
  const data =
    name === "desktop_list_windows"
      ? existsSync(__dirname + "/windows") ? JSON.parse(readFileSync(__dirname + "/windows", "utf8")) : []
      : name === "desktop_list_displays"
      ? [{ id: "1", bounds: { x: 0, y: 0, width: 1500, height: 1000 } }, { id: "3", bounds: { x: 1500, y: -200, width: 2500, height: 1400 } }]
      : name === "desktop_clipboard_get"
      ? { format: "text", text: "copied" }
      : name === "desktop_get"
      ? { value: readFileSync(__dirname + "/address", "utf8") }
      : name === "desktop_snapshot"
      ? (args.window_id === "b1" && args.max_depth === 8) || !existsSync(__dirname + "/field")
        ? { window: { id: args.window_id }, tree: { children: [{ role: "textfield", ref_id: "@bar:e1", value: existsSync(__dirname + "/address") ? readFileSync(__dirname + "/address", "utf8") : "" }] } }
        : JSON.parse(readFileSync(__dirname + (args.skeleton ? "/outline" : "/field"), "utf8"))
      : name === "desktop_permissions"
      ? { accessibility: state("accessibility"), screen_recording: state("screen") }
      : { name, args, headed: process.argv.includes("--headed"), disposition: { delivery: name } };
  say(id, { content: [{ type: "text", text: JSON.stringify({ ok: true, data }) }] });
});
`;

let folder: string;
let computer: Computer;
let held: (acts: boolean) => string | undefined;
let closed: string[];
const kept = {
  isVeynode: (url: string) => new URL(url).port === "4480",
  closed: () => closed,
  windowPid: () => undefined,
};
let shown: (ComputerUse | null)[];
/** What the person was asked, and what they say. */
let asked: string[];
let answer: string | undefined;

const user = (sessionId: string): OwnUser => ({
  sessionId,
  pointer: sessionId === "a" ? { name: "Claude Code", color: "#d97757" } : { name: "Codex" },
  ask: (title) => {
    asked.push(title);
    return Promise.resolve(answer);
  },
});
const call = async (sessionId: string, name: string, args: Record<string, unknown> = {}) => {
  const { content, isError = false } = await runTool(computerTools(computer, user(sessionId)), name, args);
  return { text: content[0]?.type === "text" ? content[0].text : "", isError };
};
const click = (sessionId: string, ref = "@s1:e1") => call(sessionId, "computer_click", { ref });

beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), "veynode-computer-"));
  writeFileSync(join(folder, "agent-desktop"), PROGRAM, { mode: 0o700 });
  [held, closed, shown, asked, answer] = [() => undefined, [], [], [], "always"];
  computer = new Computer({
    program: join(folder, "agent-desktop"),
    isOn: () => true,
    held: (acts) => held(acts),
    kept,
    onChange: (using) => shown.push(using),
    patience: 0,
  });
});
afterEach(async () => {
  await computer.close();
  rmSync(folder, { recursive: true, force: true });
});

test("the person is asked once in a chat, and again after they pressed Stop", async () => {
  await Promise.all([click("a"), click("a"), call("a", "computer_windows")]);
  expect(asked).toEqual(["Use this computer"]);
  computer.stop("a");
  await click("a");
  expect(asked).toHaveLength(2);
});

test.skipIf(process.platform === "win32")(
  "its folder is closed to other accounts, else Linux has no clipboard",
  async () => {
    chmodSync(folder, 0o775);
    await call("a", "computer_clipboard", { text: "new" });
    expect(statSync(folder).mode & 0o777).toBe(0o755);
  },
);

test("an agent hears that nobody has answered yet, and waits on for the same answer", async () => {
  jest.useFakeTimers();
  try {
    const late = Promise.withResolvers<string>();
    const slow: OwnUser = { ...user("a"), ask: (title) => (asked.push(title), late.promise) };
    const windows = () => runTool(computerTools(computer, slow), "computer_windows", {});
    const first = windows();
    while (asked.length === 0) await new Promise((resolve) => setImmediate(resolve));
    await Promise.resolve();
    jest.advanceTimersByTime(45_000);
    expect(JSON.stringify(await first)).toContain("not answered yet");
    const second = windows();
    late.resolve("always");
    expect(await second).toEqual({ content: [{ type: "text", text: "No windows" }] });
    expect(asked).toHaveLength(1);
  } finally {
    jest.useRealTimers();
  }
});

test("a click is only done again when it is sure that it was not", async () => {
  expect(await click("a", "@s1:e7")).toEqual({ text: "Sent (desktop_click)", isError: false });
  expect(await click("a", "@s1:e8")).toMatchObject({ isError: true, text: expect.stringContaining("uncertain") });
});

test("what was declined is not asked again in the same turn", async () => {
  answer = "no";
  expect(await click("a")).toMatchObject({ isError: true });
  expect(await click("a")).toMatchObject({ isError: true });
  expect(asked).toHaveLength(1);
  computer.release("a");
  await click("a");
  expect(asked).toHaveLength(2);
  expect(shown).toEqual([]);
});

test("each app that is opened and the real mouse are asked for by themselves", async () => {
  await click("a");
  answer = "once";
  await call("a", "computer_open_app", { app: "Notes" });
  await call("a", "computer_open_app", { app: "Notes" });
  answer = "always";
  await call("a", "computer_mouse", { action: "hover", ref: "@s1:e1" });
  await call("a", "computer_mouse", { action: "hover", ref: "@s1:e1" });
  expect(asked).toEqual(["Use this computer", "Open Notes", "Open Notes", "Use the real mouse"]);
});

test("nobody is asked about apps while the person lets the agent do all, here and on another computer", async () => {
  const free: OwnUser = { ...user("a"), isBypassed: () => true };
  const tools = computerTools(computer, free);
  expect((await runTool(tools, "computer_open_app", { app: "Notes" })).isError).toBeFalsy();
  expect((await runTool(tools, "computer_clipboard", {})).isError).toBeFalsy();
  const { there } = fromMac();
  expect((await there("computer_open_app", { app: "Notes" }, free)).isError).toBe(false);
  expect(asked).toEqual([]);
});

/** Twice as fine as a window of 1400 x 700, and larger than a picture may be. */
async function drawWindow(): Promise<void> {
  const pixel = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";
  const png = new Bun.Image(Buffer.from(pixel, "base64")).resize(2800, 1400, { fit: "fill" }).png();
  await png.write(join(folder, "picture.png"));
}

test("a place in a picture is clicked where it is in the window, as long as that has not changed", async () => {
  const shows = (width: number, height: number) =>
    writeFileSync(join(folder, "windows"), JSON.stringify([{ id: "w1", app_name: "Maps", bounds: { width, height } }]));
  const at = (x: number, y: number) => call("a", "computer_click", { window: "w1", at: { x, y } });
  const tools = computerTools(computer, user("a"));
  const use = (name: string, args: object) => runTool(tools, name, { ...args });
  await drawWindow();
  shows(1400, 700);
  expect(await at(700, 350)).toMatchObject({ isError: true, text: expect.stringContaining("computer_screenshot") });
  const { content } = await use("computer_screenshot", { app: "Maps" });
  expect(content.at(-1)).toEqual({ type: "text", text: "The window w1, 1400 x 700 px in this picture" });
  await use("computer_click", { window: "w1", at: { x: 700, y: 350 } });
  expect(await use("computer_click", { window: "w1", at: { x: 1400, y: 0 } })).toMatchObject({ isError: true });
  shows(700, 350);
  expect(await use("computer_click", { window: "w1", at: { x: 700, y: 350 } })).toMatchObject({ isError: true });
  await use("computer_screenshot", { window: "w1" });
  await use("computer_click", { window: "w1", at: { x: 700, y: 350 } });
  // One with a shadow around it.
  shows(700, 300);
  await use("computer_screenshot", { window: "w1" });
  expect(await use("computer_click", { window: "w1", at: { x: 1, y: 1 } })).toMatchObject({ isError: true });
  expect(readFileSync(join(folder, "clicked"), "utf8")).toBe("w1 700,350\nw1 350,175\n");
});

test("what was copied is only read when the person lets the agent, and an app only closed then", async () => {
  await click("a");
  answer = "no";
  expect(await call("a", "computer_clipboard")).toMatchObject({ isError: true });
  expect(await call("a", "computer_close_app", { app: "Notes" })).toMatchObject({ isError: true });
  computer.release("a");
  answer = "once";
  expect(await call("a", "computer_clipboard")).toEqual({ text: "copied", isError: false });
  // Only the program with the real mouse may replace what the person has copied.
  expect((await call("a", "computer_clipboard", { text: "new" })).isError).toBe(false);
  expect(readFileSync(join(folder, "copied"), "utf8")).toBe("new --headed");
  expect(asked).toEqual([
    ...["Use this computer", "Read the clipboard", "Close Notes"],
    ...["Read the clipboard", "Write to the clipboard"],
  ]);
});

test("a secret goes only into a field that hides it, as long as that is the one the person was shown", async () => {
  const shows = (title: string, states: string[]) =>
    writeFileSync(
      join(folder, "field"),
      JSON.stringify({ app: "Shop", window: { title }, tree: { role: "textfield", name: "Password", states } }),
    );
  const find = () => secretField(computer, user("a"), "@s1:e1");
  const { signal } = new AbortController();
  shows("Sign in", ["focused"]);
  await expect(find()).rejects.toThrow("hand_over");
  shows("Sign in", ["secure"]);
  const { place, put } = await find();
  expect(place).toEqual({ kind: "field", app: "Shop", window: "Sign in", field: "Password" });
  shows("Forum", ["secure"]);
  await expect(put("made-up", signal)).rejects.toThrow("not the one");
  expect(existsSync(join(folder, "set"))).toBe(false);
  shows("Sign in", ["secure"]);
  held = (acts) => (acts ? "A question waits" : undefined);
  expect(await put("made-up", signal)).not.toContain("made-up");
  expect(readFileSync(join(folder, "set"), "utf8")).toBe("made-up");
});

test("chats work at the same time, but only one of them in an app until its turn ends", async () => {
  const looks = (app: string, id: string) => {
    writeFileSync(join(folder, "field"), JSON.stringify({ app, tree: { role: "button", ref_id: `@${id}:e1` } }));
    return call("a", "computer_look", { app });
  };
  await looks("Notes", "n1");
  await looks("Mail", "m1");
  const [first, second] = await Promise.all([click("a", "@n1:e1"), click("b", "@n1:e1")]);
  expect(first.isError).toBe(!second.isError);
  const [one, other] = first.isError ? ["b", "a"] : ["a", "b"];
  expect((first.isError ? first : second).text).toContain("Another chat uses Notes");
  expect(await click(other, "@m1:e1")).toMatchObject({ isError: false });
  // To look there disturbs nobody.
  expect(await call(other, "computer_look", { app: "Notes" })).toMatchObject({ isError: false });
  const steps = [{ do: "click", ref: "@m1:e1" }];
  expect((await call(one, "computer_do", { app: "Notes", steps })).text).toContain("Another chat uses Mail");
  expect(computer.using).toEqual({ sessionId: "a", others: ["b"] });
  computer.release(one);
  expect(await click(other, "@n1:e1")).toMatchObject({ isError: false });
  expect(computer.using).toEqual({ sessionId: other });
});

test("a fifth chat has to wait for one of the four", async () => {
  for (const id of ["a", "b", "c", "d"]) await click(id);
  expect((await click("e")).text).toContain("4 other chats use this computer");
  computer.release("c");
  expect(await click("e")).toMatchObject({ isError: false });
});

test("a window with more in it than an agent can read comes as its large parts", async () => {
  const text = { role: "statictext", name: "x".repeat(200) };
  writeFileSync(join(folder, "field"), JSON.stringify({ app: "Web", tree: { children: Array(200).fill(text) } }));
  const outline = { role: "scrollarea", ref_id: "@s1:e4", children_count: 200 };
  writeFileSync(join(folder, "outline"), JSON.stringify({ app: "Web", tree: outline }));
  const { text: said } = await call("a", "computer_look", { app: "Web" });
  expect(said).toStartWith("Web\n@s1:e4 scrollarea … 200 inside\n(There is more");
});

test("the one who clicks has a pointer in its colour, until its turn ends", async () => {
  const onScreen = () => readFileSync(join(folder, "screen"), "utf8").trim().split("\n");
  await call("a", "computer_windows");
  await Promise.all([click("a"), click("a")]);
  computer.release("a");
  await click("b");
  await computer.close();
  expect(onScreen()).toEqual(["enable #d97757", "click", "click", "disable", "enable #328cff", "click", "disable"]);
  // The next programs have the same refs.
  computer.release("b");
  await click("a");
  expect(readFileSync(join(folder, "sessions"), "utf8")).toBe("kept");
});

test("there is no pointer over another window that covers the one it is in", async () => {
  const box = (x: number) => ({ x, y: 0, width: 800, height: 600 });
  const front = { id: "w-0", app_name: "Mail", visible: true, is_focused: true, bounds: box(100) };
  const beside = { id: "w-1", app_name: "Notes", visible: true, bounds: box(900) };
  const under = { id: "w-2", app_name: "Maps", visible: true, bounds: box(0) };
  const away = { id: "w-3", app_name: "Music", visible: true, minimized: true, bounds: box(900) };
  writeFileSync(join(folder, "windows"), JSON.stringify([front, beside, under, away]));
  const press = (app: string) => computer.run(user("a"), { command: "press", args: { app }, acts: true });
  for (const app of ["Notes", "Maps", "Mail", "Music", "Notes"]) await press(app);
  // It is watched from here on: the next one there does not wait for a look at all windows.
  writeFileSync(join(folder, "windows"), JSON.stringify([{ ...beside, minimized: true }]));
  await press("Notes");
  await computer.close();
  const onScreen = readFileSync(join(folder, "screen"), "utf8").trim().split("\n");
  expect(onScreen).toEqual(["enable #d97757", "disable", "enable #d97757", "disable", "enable #d97757", "disable"]);
});

test("the one who only looks has a pointer too, on the frame of that window", async () => {
  const button = (ref_id: string, more = {}) => ({ role: "button", ref_id, ...more });
  const tree = {
    role: "window",
    children: [
      { role: "scrollarea", children: [button("@s1:e1")] },
      button("@s1:e2", { states: ["disabled"] }),
      { role: "toolbar", children: [button("@s1:e3")] },
    ],
  };
  writeFileSync(join(folder, "field"), JSON.stringify({ tree }));
  await call("a", "computer_look", { window: "w-1" });
  await click("a");
  await computer.close();
  expect(readFileSync(join(folder, "screen"), "utf8").trim().split("\n")).toEqual([
    "enable #d97757",
    "to @s1:e3",
    "click",
    "disable",
  ]);
});

test("the display is the one with most of the window that the agent is at, until its turn ends", async () => {
  const at = (id: string, app_name: string, x: number, more = {}) => ({
    id,
    app_name,
    visible: true,
    bounds: { x, y: 0, width: 800, height: 600 },
    ...more,
  });
  const windows = [
    at("w1", "Maps", 100),
    at("w2", "Notes", 1400),
    at("w3", "Mail", 100),
    at("w4", "Mail", 2000, { is_focused: true }),
    at("w5", "Music", 2000, { minimized: true }),
  ];
  writeFileSync(join(folder, "windows"), JSON.stringify(windows));
  expect(await computer.display()).toBeUndefined();
  const displays: (string | undefined)[] = [];
  for (const where of [{ window: "w1" }, { window: "w2" }, { app: "mail" }, { window: "w5" }]) {
    await call("a", "computer_look", where);
    displays.push(await computer.display());
  }
  expect(displays).toEqual(["1", "3", "3", undefined]);
  await call("a", "computer_look", { window: "w2" });
  // Another agent does not take the picture away from the first one.
  await call("b", "computer_look", { window: "w1" });
  expect(await computer.display()).toBe("3");
  computer.release("a");
  expect(await computer.display()).toBe("1");
});

test("several steps are done in one go, and the agent hears which was not and what is in the window then", async () => {
  writeFileSync(join(folder, "field"), JSON.stringify({ app: "Form", tree: { role: "button", name: "Save" } }));
  const steps = [
    { do: "replace", ref: "@s1:e1", text: "Ada" },
    { do: "click", ref: "@s1:e2" },
  ];
  const all = await call("a", "computer_do", { app: "Form", steps });
  expect(all).toEqual({ text: '1. replace: Done\n2. click: Done\n\nForm\nbutton "Save"', isError: false });
  expect(JSON.parse(readFileSync(join(folder, "batch"), "utf8"))).toEqual([
    { command: "set-value", args: { ref_id: "@s1:e1", value: "Ada" } },
    { command: "click", args: { ref_id: "@s1:e2", timeout_ms: 4000 } },
    { command: "wait", args: { ms: 300 } },
  ]);
  const stale = [{ do: "click", ref: "@s1:e8" }, ...steps];
  const some = await call("a", "computer_do", { app: "Form", steps: stale });
  expect(some.isError).toBe(true);
  expect(some.text).toStartWith('1. click: {"code":"STALE_REF"}\n2. replace: Not done\n3. click: Not done');
  expect(some.text).toContain('button "Save"');
});

test("steps that are on their way end when the person takes the screen", async () => {
  const running = call("a", "computer_do", { app: "Form", steps: [{ do: "click", ref: "@s1:e9" }] });
  while (!existsSync(join(folder, "batch"))) await new Promise((resolve) => setImmediate(resolve));
  held = () => "The person has the screen";
  expect(await running).toMatchObject({ isError: true, text: expect.stringContaining("Some of the steps were done") });
});

test("while the person decides an agent only looks, and not even that while they have the screen", async () => {
  await click("a");
  held = (acts) => (acts ? "A question waits" : undefined);
  expect(await click("a")).toMatchObject({ isError: true, text: expect.stringContaining("A question waits") });
  expect(await call("a", "computer_windows")).toMatchObject({ isError: false });
  held = () => "The person has the screen";
  expect(await call("a", "computer_windows")).toMatchObject({ isError: true });
});

test("Stop ends what runs", async () => {
  await click("a");
  const running = click("a", "@s1:e9");
  // It is on its way once the one after it is answered.
  await click("a");
  computer.stop("a");
  expect(await running).toEqual({ text: "The person stopped this", isError: true });
});

test("the screen stays an agent's while something of it still runs, however long ago the last one ended", async () => {
  jest.useFakeTimers();
  try {
    await click("a");
    const running = click("a", "@s1:e9");
    // It is on its way once the one after it is answered.
    await click("a");
    jest.advanceTimersByTime(60_000);
    expect(computer.using).toEqual({ sessionId: "a" });
    computer.stop("a");
    expect(await running).toEqual({ text: "The person stopped this", isError: true });
    await click("a");
    jest.advanceTimersByTime(60_000);
    expect(computer.using).toBeNull();
  } finally {
    jest.useRealTimers();
  }
});

test("without macOS's permission nobody is asked, and the agent is told what to do", async () => {
  writeFileSync(join(folder, "denied-accessibility"), "");
  expect((await click("a")).text).toContain("Accessibility is missing");
  expect(asked).toEqual([]);
  expect(shown).toEqual([{ sessionId: "a", missing: ["accessibility"] }]);
  expect(await computer.status()).toEqual({ available: true, missing: ["accessibility"] });
  rmSync(join(folder, "denied-accessibility"));
  expect(await click("a")).toMatchObject({ isError: false });
});

/** The agents of a Mac, for which this computer is another one: Mini. */
function fromMac(patience = 0) {
  const stops: string[] = [];
  /** How the Mac is now: the line it calls by, and what keeps its agents from every screen. */
  const mac = {
    ...{ name: "Mac", line: "first", others: true },
    held: (_acts: boolean): string | undefined => undefined,
    /** What happens there while an answer from here is on its way. */
    meanwhile: () => {},
  };
  const start = () =>
    new ForOthers<string>({
      computer,
      onStopped: (line, sessionId) => stops.push(`${line} ${sessionId}`),
      onWork: () => {},
    });
  /** What this computer runs for it. */
  const mini = { forOthers: start(), restart: () => void (mini.forOthers = start()) };
  const other = {
    ...{ id: "mini", name: "Mini", said: "Mini", look: async () => undefined, global: () => undefined },
    run: async (params) => {
      const answer = await mini.forOthers.run(mac.line, params);
      mac.meanwhile();
      return answer;
    },
    release: (params) => mini.forOthers.release(params),
  } satisfies Partial<OtherComputer> as unknown as OtherComputer;
  const own = new Computer({ program: undefined, isOn: () => false, held: () => undefined, kept, onChange: () => {} });
  const screens = new Screens({
    ...{ own, name: () => mac.name, others: () => (mac.others ? [other] : []) },
    ...{ held: (acts) => mac.held(acts), patience },
  });
  const there = async (name: string, args: object = {}, asking = user("a")) => {
    const { content, isError = false } = await runTool(screens.tools(asking), name, { computer: "mini", ...args });
    return { text: content[0]?.type === "text" ? content[0].text : "", isError };
  };
  const clickThere = (ref = "@s1:e1", sessionId = "a") => there("computer_click", { ref }, user(sessionId));
  return { mini, screens, stops, mac, there, clickThere };
}
const stopped = { text: "The person stopped this", isError: true };

test("an agent on another computer uses this one by its rules, and the person is asked in its own chat", async () => {
  const { screens, there, clickThere } = fromMac();
  expect((await there("computer_list")).text).toStartWith(
    "Mac (this one, which has no apps that agents can use)\nMini",
  );
  expect((await Promise.all([clickThere(), clickThere()])).map(({ isError }) => isError)).toEqual([false, false]);
  answer = "once";
  await there("computer_open_app", { app: "Notes" });
  await there("computer_open_app", { app: "Notes" });
  await there("computer_close_app", { app: "Notes" });
  await there("computer_clipboard");
  expect(asked).toEqual([
    ...["Use Mini", "Open Notes on Mini", "Open Notes on Mini"],
    ...["Close Notes on Mini", "Read the clipboard on Mini"],
  ]);
  held = () => "The person has taken over the screen";
  expect(await clickThere()).toMatchObject({ isError: true, text: expect.stringContaining("taken over") });
  held = () => undefined;
  // One session at a time in an app, wherever it is.
  const steps = [{ do: "press", keys: "return" }];
  expect((await call("b", "computer_do", { app: "Notes", steps })).text).toContain("Another chat uses Notes");
  screens.release("a");
  answer = "always";
  expect(await click("b")).toMatchObject({ isError: false });
  computer.release("b");

  screens.stop("a");
  [asked, answer] = [[], "no"];
  expect(await clickThere()).toMatchObject({ isError: true, text: expect.stringContaining("did not allow") });
  await clickThere();
  expect(asked).toEqual(["Use Mini"]);
});

test("steps on another computer are not done again when the person takes its screen after them", async () => {
  const { there } = fromMac();
  writeFileSync(join(folder, "field"), JSON.stringify({ app: "Form" }));
  held = (acts) => (acts || !existsSync(join(folder, "batch")) ? undefined : "The person has taken over the screen");
  const said = await there("computer_do", { app: "Form", steps: [{ do: "click", ref: "@s1:e1" }] });
  expect(said.text).toContain("1. click: Done\n\nThe window cannot be read now: The person has taken over");
  expect(readFileSync(join(folder, "batch"), "utf8").match(/"click"/g)).toHaveLength(1);
});

test("an agent on another computer can click a place in the last picture it got from here", async () => {
  const { there } = fromMac();
  await drawWindow();
  const bounds = { width: 1400, height: 700 };
  writeFileSync(join(folder, "windows"), JSON.stringify([{ id: "w1", app_name: "Maps", bounds }]));
  await there("computer_screenshot", { window: "w1" });
  expect(await there("computer_click", { window: "w1", at: { x: 700, y: 350 } })).toMatchObject({ isError: false });
  expect(readFileSync(join(folder, "clicked"), "utf8")).toBe("w1 700,350\n");
});

test("Stop on this computer ends what an agent of another one does, which then has to ask again", async () => {
  const { mini, screens, stops, clickThere } = fromMac();
  await clickThere();
  const running = clickThere("@s1:e9");
  await clickThere();
  expect(mini.forOthers.stop("a")).toBe(true);
  expect(await running).toEqual(stopped);
  expect(stops).toEqual(["first a"]);
  screens.stop("a");
  expect(await clickThere()).toMatchObject({ isError: false });
  expect(asked).toEqual(["Use Mini", "Use Mini"]);
});

test("Stop on this computer holds when the other one could not hear it", async () => {
  const lost: Record<string, (mini: ReturnType<typeof fromMac>["mini"]) => void> = {
    "the line was dead, and this one noticed": ({ forOthers }) => forOthers.left("first"),
    "the line was dead, and it comes back before that": () => {},
    "this one started again": ({ restart }) => restart(),
  };
  for (const [how, happens] of Object.entries(lost)) {
    const { mini, mac, clickThere } = fromMac();
    asked = [];
    await clickThere();
    mini.forOthers.stop("a");
    happens(mini);
    mac.line = "second";
    // It comes with what the person allowed before.
    const first = await clickThere();
    if (first.isError) expect(first).toEqual(stopped);
    else expect(asked, how).toHaveLength(2);
    expect(await clickThere()).toMatchObject({ isError: false });
    expect(asked, how).toEqual(["Use Mini", "Use Mini"]);
    mini.forOthers.stop("a");
  }
});

test("a click that waits for the person's answer is not done when they press Stop instead", async () => {
  const { screens, there } = fromMac();
  const late = Promise.withResolvers<string>();
  const slow: OwnUser = { ...user("a"), ask: (title) => (asked.push(title), late.promise) };
  const waiting = there("computer_click", { ref: "@s1:e1" }, slow);
  while (asked.length === 0) await new Promise((resolve) => setImmediate(resolve));
  screens.stop("a");
  late.resolve("always");
  expect(await waiting).toEqual(stopped);
  expect(existsSync(join(folder, "screen"))).toBe(false);
});

test("nothing is asked after Stop, though this computer wanted it asked just before", async () => {
  const { screens, mac, clickThere } = fromMac();
  mac.meanwhile = () => screens.stop("a");
  expect(await clickThere()).toEqual(stopped);
  expect(asked).toEqual([]);
});

test("Stop where the agent is ends what still runs here when its turn is over", async () => {
  const { screens, clickThere } = fromMac();
  await clickThere();
  const running = clickThere("@s1:e9");
  await clickThere();
  screens.release("a");
  expect(computer.using).toBeNull();
  screens.stop("a");
  expect(await running).toEqual(stopped);
});

test("a call waits for the answer to the agent's own question, and what was allowed once is not lost", async () => {
  const { mac, there, clickThere } = fromMac();
  await clickThere();
  const late = Promise.withResolvers<string>();
  const slow: OwnUser = { ...user("a"), ask: (title) => (asked.push(title), late.promise) };
  const open = () => there("computer_open_app", { app: "Notes" }, slow);
  mac.held = () => (asked.length > 1 ? "A question waits" : undefined);
  const first = open();
  while (asked.length === 1) await new Promise((resolve) => setImmediate(resolve));
  const second = open();
  // It is asked for beside the first one.
  await clickThere();
  mac.held = () => undefined;
  held = () => "The person has taken over";
  late.resolve("once");
  expect((await Promise.all([first, second])).map(({ text }) => text)).toEqual([
    expect.stringContaining("taken over"),
    expect.stringContaining("taken over"),
  ]);
  held = () => undefined;
  expect(await open()).toMatchObject({ isError: false });
  expect(asked).toEqual(["Use Mini", "Open Notes on Mini"]);
});

test("what the person takes back while a call waits for another computer is asked again", async () => {
  const { screens, clickThere } = fromMac();
  await clickThere();
  const [use] = screens.allowedIn("a");
  expect(use).toMatchObject({ title: "Use Mini", about: "computer" });
  // Taken back while it is on its way.
  held = () => {
    screens.disallow("a", use!.id);
    return "The person has taken over";
  };
  expect((await clickThere()).text).toContain("taken over");
  held = () => undefined;
  [asked, answer] = [[], "no"];
  expect((await clickThere()).text).toContain("did not allow");
  expect(asked).toEqual(["Use Mini"]);
  expect(screens.allowedIn("a")).toEqual([]);
});

test("what was allowed on another computer is no more in the list once Veynode there has started again", async () => {
  const { mini, screens, clickThere } = fromMac();
  await clickThere();
  mini.restart();
  await clickThere();
  expect(asked).toEqual(["Use Mini", "Use Mini"]);
  const [use, ...others] = screens.allowedIn("a");
  expect(others).toEqual([]);
  screens.disallow("a", use!.id);
  await clickThere();
  expect(asked).toHaveLength(3);
});

test("what the person does or is asked where the agent is keeps it from the other screens too", async () => {
  const { mac, there, clickThere } = fromMac();
  await clickThere();
  mac.held = (acts) => (acts ? "A question waits" : undefined);
  expect(await clickThere()).toMatchObject({ isError: true, text: expect.stringContaining("A question") });
  expect(await there("computer_windows")).toMatchObject({ isError: false });
  mac.held = () => "The person has taken over";
  expect(await there("computer_windows")).toMatchObject({ isError: true });
});

test("a call that waits for this screen is not done once a question waits where the agent is", async () => {
  // It looks again once.
  const { mac, clickThere } = fromMac(100);
  await clickThere();
  const before = readFileSync(join(folder, "screen"), "utf8");
  // The person gives this screen back, and in the same moment is asked something there.
  held = () => {
    held = () => undefined;
    mac.held = () => "A question waits";
    return "The person has taken over";
  };
  expect(await clickThere()).toMatchObject({ isError: true, text: expect.stringContaining("A question") });
  expect(readFileSync(join(folder, "screen"), "utf8")).toBe(before);
});

test("a computer is known by the name it has now, and one that is gone is not taken for this one", async () => {
  const { mac, there, screens } = fromMac();
  const tools = screens.tools(user("a"));
  mac.name = "Studio";
  const windows = async (name: string) => {
    const { content } = await runTool(tools, "computer_windows", { computer: name });
    return JSON.stringify(content);
  };
  // The own one has none here.
  expect(await windows("Studio")).toContain("This computer has no apps");
  expect(await windows("Mac")).toContain("no computer called Mac: Studio, Mini");
  mac.others = false;
  expect(await there("computer_press", { app: "Notes", keys: "cmd+a" })).toMatchObject({
    isError: true,
    text: expect.stringContaining("no computer called mini"),
  });
});

test("an agent whose computer has gone gives this one up", async () => {
  const { mini, clickThere } = fromMac();
  await clickThere();
  const running = clickThere("@s1:e9");
  await clickThere();
  mini.forOthers.left("first");
  expect(await running).toEqual(stopped);
  expect(await click("b")).toMatchObject({ isError: false });
});

test("what macOS does not permit here is still shown when the agent's computer has gone", async () => {
  writeFileSync(join(folder, "denied-accessibility"), "");
  const { mini, clickThere } = fromMac();
  expect((await clickThere()).text).toContain("in Veynode on Mini");
  mini.forOthers.left("first");
  expect(computer.using).toEqual({ sessionId: "a", missing: ["accessibility"] });
});

/** A browser with one window, which shows this. */
function browse(address: string) {
  writeFileSync(join(folder, "address"), address);
  const bounds = { width: 1400, height: 700 };
  const window = { id: "b1", app_name: "Brave Browser", title: "Your accounts", is_focused: true, bounds };
  writeFileSync(join(folder, "windows"), JSON.stringify([window]));
  const tree = { role: "button", name: "Pay", ref_id: "@page:e1" };
  writeFileSync(join(folder, "field"), JSON.stringify({ app: "Brave Browser", window: { id: "b1" }, tree }));
}

test("a page of Veynode in a browser is only looked at, by whichever way", async () => {
  browse("localhost:4480/next");
  expect(await call("a", "computer_look", { app: "Brave Browser" })).toMatchObject({ isError: false });
  await drawWindow();
  const tools = computerTools(computer, user("a"));
  expect(await runTool(tools, "computer_screenshot", { window: "b1" })).not.toMatchObject({ isError: true });
  const press = { do: "press", keys: "return" };
  const ways: [string, object][] = [
    ["computer_click", { ref: "@page:e1" }],
    ["computer_click", { ref: "@long:e1" }],
    ["computer_click", { window: "b1", at: { x: 1, y: 1 } }],
    ["computer_type", { ref: "@page:e1", text: "yes" }],
    ["computer_press", { app: "Brave Browser", keys: "return" }],
    ["computer_mouse", { action: "drag", ref: "@page:e1", to: "@page:e1" }],
    ["computer_do", { app: "Brave Browser", steps: [press] }],
  ];
  const { there } = fromMac();
  for (const [name, args] of ways) {
    const said = await runTool(tools, name, { ...args });
    expect(JSON.stringify(said), name).toContain("only the person's to use");
    expect(await there(name, args, user("b")), name).toMatchObject({ isError: true });
  }
  expect(existsSync(join(folder, "batch"))).toBe(false);
  expect(await call("a", "computer_press", { app: "Veynode", keys: "return" })).toMatchObject({ isError: true });
  expect(await call("a", "computer_window", { window: "b1", action: "minimize" })).toMatchObject({ isError: false });
});

test("a site that is kept from agents is not seen in a browser either, and not named", async () => {
  browse("https://www.bank.example/accounts");
  closed = ["bank.example"];
  for (const name of ["computer_look", "computer_find", "computer_screenshot"]) {
    const said = await call("a", name, { app: "Brave Browser" });
    expect(said, name).toMatchObject({
      isError: true,
      text: expect.stringContaining("bank.example: The person keeps"),
    });
  }
  expect((await call("a", "computer_windows")).text).not.toContain("Your accounts");
  browse("news.example");
  expect(await call("a", "computer_look", { app: "Brave Browser" })).toMatchObject({ isError: false });
});

test("steps in a browser end where one has led to a page that is not for agents", async () => {
  browse("news.example");
  const steps = [
    { do: "replace", ref: "@page:e1", text: "localhost:4480" },
    { do: "wait", seconds: 0.1 },
    { do: "press", keys: "return" },
    { do: "click", ref: "@page:e1" },
  ];
  const { text, isError } = await call("a", "computer_do", { app: "Brave Browser", steps });
  expect(isError).toBe(true);
  expect(text).toStartWith('1. replace: Done\n2. wait: Done\n3. press: "Veynode is only');
  expect(text).toContain("4. click: Not done");
  expect(readFileSync(join(folder, "batch"), "utf8")).not.toContain("press");
});

test("a window is told in lines, without what is only around other things", () => {
  const button = { role: "button", name: "7", ref_id: "@s1:e2", available_actions: ["Click"] };
  const list = { role: "list", ref_id: "@s1:e3", children_count: 40 };
  const field = { role: "textfield", ref_id: "@s1:e4", value: "a", states: ["focused"] };
  const tree = { role: "window", name: "Main", children: [{ role: "group", children: [button, list] }, field] };
  expect(treeOf({ app: "Calculator", tree, complete: true })).toBe(
    [
      "Calculator",
      'window "Main"',
      '  @s1:e2 button "7"',
      "  @s1:e3 list … 40 inside",
      '  @s1:e4 textfield = "a" [focused]',
    ].join("\n"),
  );
});
