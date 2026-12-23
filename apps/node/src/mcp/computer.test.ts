import { afterEach, beforeEach, expect, jest, test } from "bun:test";
import type { ComputerUse } from "@veynode/protocol";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { Computer, type ComputerUser } from "./computer";
import { computerTools, secretField, treeOf } from "./computer-tools";
import { runTool } from "./tool";

/** Answers as agent-desktop does, with what it was asked. In `denied` is what macOS does not allow. */
const PROGRAM = `#!${process.execPath}
const { appendFileSync, existsSync, readFileSync } = require("node:fs");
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
  if (name === "desktop_set_value") appendFileSync(__dirname + "/set", args.value);
  if (name.startsWith("desktop_cursor_overlay_") || name === "desktop_click")
    appendFileSync(__dirname + "/screen", [name.split("_").at(-1), args.label, args.accent].filter(Boolean).join(" ") + "\\n");
  // This one never ends by itself.
  if (args.ref_id === "@s1:e9") return;
  // These are not done in a short time: one is known not to be, the other not.
  const busy = { "@s1:e7": "not_delivered", "@s1:e8": "delivery_uncertain" }[args.ref_id];
  if (busy && args.timeout_ms)
    return say(id, { content: [{ type: "text", text: JSON.stringify({ ok: false, error: { code: "TIMEOUT", disposition: { delivery: busy } } }) }] });
  const data =
    name === "desktop_list_windows"
      ? []
      : name === "desktop_snapshot"
      ? JSON.parse(readFileSync(__dirname + "/field", "utf8"))
      : name === "desktop_permissions"
      ? { accessibility: state("accessibility"), screen_recording: state("screen") }
      : { name, args, headed: process.argv.includes("--headed"), disposition: { delivery: name } };
  say(id, { content: [{ type: "text", text: JSON.stringify({ ok: true, data }) }] });
});
`;

let folder: string;
let computer: Computer;
let held: (acts: boolean) => string | undefined;
let shown: (ComputerUse | null)[];
/** What the person was asked, and what they say. */
let asked: string[];
let answer: string | undefined;

const user = (sessionId: string): ComputerUser => ({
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
  [held, shown, asked, answer] = [() => undefined, [], [], "always"];
  computer = new Computer({
    program: join(folder, "agent-desktop"),
    isOn: () => true,
    held: (acts) => held(acts),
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

test("an agent hears that nobody has answered yet, and waits on for the same answer", async () => {
  jest.useFakeTimers();
  try {
    const late = Promise.withResolvers<string>();
    const slow: ComputerUser = { ...user("a"), ask: (title) => (asked.push(title), late.promise) };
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

test("one chat has the screen until its turn ends", async () => {
  await click("a");
  expect((await click("b")).text).toContain("Another chat");
  computer.release("a");
  expect(await click("b")).toMatchObject({ isError: false });
  expect(shown).toEqual([{ sessionId: "a" }, null, { sessionId: "b" }]);
});

test("the one who clicks has a pointer with its name, until its turn ends", async () => {
  const onScreen = () => readFileSync(join(folder, "screen"), "utf8").trim().split("\n");
  await call("a", "computer_windows");
  await Promise.all([click("a"), click("a")]);
  computer.release("a");
  await click("b");
  await computer.close();
  expect(onScreen()).toEqual([
    "enable Claude Code #d97757",
    "click",
    "click",
    "disable",
    "enable Codex #328cff",
    "click",
    "disable",
  ]);
  // The next programs have the same refs.
  await click("a");
  expect(readFileSync(join(folder, "sessions"), "utf8")).toBe("kept");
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

test("without macOS's permission nobody is asked, and the agent is told what to do", async () => {
  writeFileSync(join(folder, "denied-accessibility"), "");
  expect((await click("a")).text).toContain("Accessibility is missing");
  expect(asked).toEqual([]);
  expect(shown).toEqual([{ sessionId: "a", missing: ["accessibility"] }]);
  expect(await computer.status()).toEqual({ available: true, missing: ["accessibility"] });
  rmSync(join(folder, "denied-accessibility"));
  expect(await click("a")).toMatchObject({ isError: false });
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
