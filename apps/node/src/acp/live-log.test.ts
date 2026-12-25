import { afterEach, beforeEach, expect, jest, test } from "bun:test";
import type { SessionEntry } from "@veynode/protocol";

import { LiveLog } from "./live-log";
import { Log } from "./log";

beforeEach(() => void jest.useFakeTimers());
afterEach(() => void jest.useRealTimers());

const says = (text: string): SessionEntry => ({
  type: "update",
  update: { sessionUpdate: "agent_message_chunk", content: { type: "text", text } },
});

const thinks = (parentToolUseId?: string): SessionEntry => ({
  type: "update",
  update: {
    sessionUpdate: "agent_thought_chunk",
    content: { type: "text", text: "hm" },
    ...(parentToolUseId && { _meta: { claudeCode: { parentToolUseId } } }),
  },
});
const runs = (toolCallId: string): SessionEntry => ({
  type: "update",
  update: { sessionUpdate: "tool_call", toolCallId, title: "bun test", kind: "execute", status: "in_progress" },
});
const prints = (toolCallId: string, more?: object): SessionEntry => ({
  type: "update",
  update: {
    sessionUpdate: "tool_call_update",
    toolCallId,
    _meta: { terminal_output_delta: { data: "ok\n" } },
    ...more,
  },
});

/** What pages of one session are sent, by the numbers of the entries. */
function told() {
  const log = new Log("/nowhere/events.jsonl");
  const sent: string[] = [];
  const live = new LiveLog(
    (_, entries) => void sent.push(entries.map(({ seq, until }) => (until ? `${seq}-${until}` : seq)).join(" ")),
    () => log,
  );
  const add = (...entries: SessionEntry[]) => {
    for (const entry of entries) {
      const event = { seq: log.seq + 1, at: 0, ...entry };
      log.add(event);
      live.add("s", event);
    }
  };
  /** What was sent in that time. */
  const after = (ms: number) => {
    jest.advanceTimersByTime(ms);
    return sent.splice(0);
  };
  return { live, add, after };
}

test("what an agent says goes together, and what somebody waits for goes at once, in the order it came", () => {
  const log = new Log("/nowhere/events.jsonl");
  const sent: string[] = [];
  const live = new LiveLog(
    (id, entries) => void sent.push(`${id}: ${entries.map(({ seq, until }) => `${seq}-${until ?? seq}`).join(" ")}`),
    () => log,
  );
  const add = (entry: SessionEntry) => {
    const event = { seq: log.seq + 1, at: 0, ...entry };
    log.add(event);
    live.add("s", event);
  };
  for (const words of ["a", "b", "c"]) add(says(words));
  expect(sent).toEqual([]);
  jest.advanceTimersByTime(100);
  expect(sent).toEqual(["s: 1-3"]);

  add(says("d"));
  add({ type: "turn_end", stopReason: "end_turn" });
  expect(sent).toEqual(["s: 1-3", "s: 4-4 5-5"]);
  jest.advanceTimersByTime(100);
  expect(sent).toHaveLength(2);

  add(says("e"));
  live.forget("s");
  jest.advanceTimersByTime(100);
  expect(sent).toHaveLength(2);
});

test("what a session said last goes nowhere when it is gone by then", () => {
  const log = new Log("/nowhere/events.jsonl");
  const sent: string[] = [];
  let isThere = true;
  const live = new LiveLog(
    (id) => void sent.push(id),
    () => (isThere ? log : undefined),
  );
  live.add("s", { seq: 1, at: 0, ...says("a") });
  isThere = false;
  jest.advanceTimersByTime(100);
  expect(sent).toEqual([]);
});

test("the first of a thought and of what a command prints goes soon, and the rest once a second", () => {
  const { add, after } = told();
  add(thinks(), thinks());
  expect(after(70)).toEqual(["1-2"]);
  add(thinks());
  expect(after(500)).toEqual([]);
  add(thinks());
  expect(after(500)).toEqual(["3-4"]);

  add(runs("a"));
  expect(after(70)).toEqual(["5"]);
  add(prints("a"));
  expect(after(70)).toEqual(["6"]);
  add(prints("a"));
  expect(after(900)).toEqual([]);
  expect(after(100)).toEqual(["7"]);

  // After a silence nobody waits for it.
  expect(after(1000)).toEqual([]);
  add(prints("a"));
  expect(after(70)).toEqual(["8"]);
});

test("subagents that think and commands that print at once wait together", () => {
  const { add, after } = told();
  const all = [thinks("x"), thinks("y"), prints("a"), prints("b"), thinks()];
  add(...all);
  expect(after(70)).toEqual(["1 2 3 4 5"]);
  for (let i = 0; i < 9; i++) {
    add(...all);
    expect(after(100)).toEqual([]);
  }
  expect(after(100)).toHaveLength(1);

  // Another one is new, and takes along what waits.
  add(...all, prints("c"));
  expect(after(70)).toEqual(["51 52 53 54 55 56"]);
});

test("what the pages show at once takes along what waits, and the order stays", () => {
  const { live, add, after } = told();
  add(thinks(), prints("a"));
  after(70);
  add(thinks(), runs("b"));
  expect(after(70)).toEqual(["3 4"]);
  add(prints("a"), says("Done"));
  expect(after(70)).toEqual(["5 6"]);
  add(prints("a"), prints("a", { status: "completed" }));
  expect(after(70)).toEqual(["7 8"]);

  add(thinks());
  after(70);
  add(thinks(), { type: "turn_end", stopReason: "end_turn" });
  expect(after(0)).toEqual(["10 11"]);

  add(thinks());
  expect(after(70)).toEqual(["12"]);
  add(thinks());
  // A page opens it.
  live.flush("s");
  expect(after(0)).toEqual(["13"]);
  expect(after(2000)).toEqual([]);
});
