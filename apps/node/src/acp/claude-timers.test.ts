import type { SessionUpdate } from "@agentclientprotocol/sdk";
import { afterEach, beforeEach, expect, jest, test } from "bun:test";

import { ClaudeTimers, nextOf } from "./claude-timers";

const HOUR = 60 * 60_000;
let calls = 0;

beforeEach(() => {
  jest.useFakeTimers({ now: new Date(2026, 11, 24, 16, 0) });
});
afterEach(() => {
  jest.useRealTimers();
});

/** As Claude's adapter tells of a call: its name, then what it is asked, then what became of it. */
function call(timers: ClaudeTimers, toolName: string, rawInput: object, text: string, status = "completed") {
  const toolCallId = `call ${++calls}`;
  const content = [{ type: "content", content: { type: "text", text } }];
  for (const update of [
    { sessionUpdate: "tool_call", toolCallId, title: toolName, status: "pending", _meta: { claudeCode: { toolName } } },
    { sessionUpdate: "tool_call_update", toolCallId, rawInput },
    { sessionUpdate: "tool_call_update", toolCallId, status, content },
  ])
    timers.hear(update as SessionUpdate);
}
const REPEATS = "Scheduled recurring job 164c1317 (Every 5 minutes). Next run: Dec 24 4:05pm. Session-only";
const ONCE = "Scheduled one-shot task a8f6380c (Once at 4:09 AM). Next run: Dec 25 4:09am. Session-only";

test("a task that repeats is there until Claude Code takes it back, also in a new process", () => {
  let kept: Record<string, number> = {};
  const timers = new ClaudeTimers(kept, (tasks) => (kept = tasks));
  call(timers, "CronCreate", { cron: "*/5 * * * *", recurring: true }, REPEATS);
  timers.ended();
  const again = new ClaudeTimers(kept, (tasks) => (kept = tasks));
  expect(again.hasTasks).toBe(true);
  expect(again.left).toBeGreaterThan(24 * HOUR);
  call(again, "CronDelete", { id: "164c1317" }, "Cancelled job 164c1317.");
  expect(again.left).toBe(0);
  expect(kept).toEqual({});
});

test("a task for a single time is over after that", () => {
  const timers = new ClaudeTimers({}, () => {});
  call(timers, "CronCreate", { cron: "9 4 * * *", recurring: false }, ONCE);
  expect(timers.left / HOUR).toBeCloseTo(12.2, 0);
  jest.setSystemTime(new Date(2026, 11, 25, 5, 0));
  expect(timers.left).toBe(0);
  call(timers, "CronCreate", { cron: "0 9 2 1 *", recurring: false }, ONCE);
  expect(new Date(Date.now() + timers.left).toDateString()).toBe(new Date(2027, 0, 2).toDateString());
});

test("a wakeup ends with the process, and one that failed or was taken back is none", () => {
  const timers = new ClaudeTimers({}, () => {});
  call(timers, "ScheduleWakeup", { delaySSeconds: 60 }, "InputValidationError", "failed");
  expect(timers.left).toBe(0);
  call(timers, "ScheduleWakeup", { delaySeconds: 1200 }, "Next wakeup scheduled for 16:20:00");
  expect(timers.hasWakeup).toBe(true);
  expect(timers.hasTasks).toBe(false);
  call(timers, "ScheduleWakeup", { stop: true }, "Stopped");
  expect(timers.left).toBe(0);
  call(timers, "ScheduleWakeup", { delaySeconds: 1200 }, "Next wakeup scheduled for 16:20:00");
  timers.ended();
  expect(timers.left).toBe(0);
});

test("it says when it goes on by itself, and for what", () => {
  let told = 0;
  const timers = new ClaudeTimers(
    {},
    () => {},
    {},
    () => told++,
  );
  call(timers, "CronCreate", { cron: "*/7 * * * *", prompt: "Look at the build", recurring: true }, REPEATS);
  call(timers, "CronCreate", { cron: "9 4 25 12 *", prompt: "Say good night", recurring: false }, ONCE);
  const wakeup = { delaySeconds: 60, reason: "The deploy takes a minute", prompt: "/loop" };
  call(timers, "ScheduleWakeup", wakeup, "Next wakeup scheduled for 16:01:30 (in 90s).");
  const build = { at: new Date(2026, 11, 24, 16, 7).getTime(), what: "Look at the build", repeats: true };
  const night = { at: new Date(2026, 11, 25, 4, 9).getTime(), what: "Say good night" };
  const deploy = { at: Date.now() + 90_000, what: "The deploy takes a minute" };
  expect(timers.wakes).toEqual([deploy, build, night] as typeof timers.wakes);
  told = 0;
  jest.advanceTimersByTime(90_000);
  expect(told).toBe(1);
  expect(timers.wakes[0]).toMatchObject(build);
  jest.advanceTimersByTime(6 * 60_000);
  expect(timers.wakes[0]!.at).toBe(new Date(2026, 11, 24, 16, 14).getTime());
  timers.ended();
  expect(timers.wakes).toHaveLength(2);
});

test("a line of cron says when it is next", () => {
  const next = (cron: string) => {
    const at = nextOf(cron);
    return at === undefined ? undefined : new Date(at).toString().slice(0, 21);
  };
  expect(next("0 9 * * 1-5")).toBe("Fri Dec 25 2026 09:00");
  expect(next("30 8,18 * * *")).toBe("Thu Dec 24 2026 18:30");
  expect(next("0 0 1 * 0")).toBe("Sun Dec 27 2026 00:00");
  expect(next("0 0 * * 7")).toBe("Sun Dec 27 2026 00:00");
  expect(next("0 0 30 2 *")).toBeUndefined();
  expect(next("@daily")).toBeUndefined();
  expect(next("0 25 * * *")).toBeUndefined();
});
