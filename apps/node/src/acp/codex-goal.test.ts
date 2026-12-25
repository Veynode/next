import type { AnyMessage } from "@agentclientprotocol/sdk";
import { afterEach, beforeEach, expect, jest, test } from "bun:test";

import { withoutTaskUpdates } from "./claude-tasks";
import { withGoalTurns } from "./codex-goal";

beforeEach(() => void jest.useFakeTimers());
afterEach(() => void jest.useRealTimers());

function listen() {
  const turns: number[] = [];
  const through = withGoalTurns();
  void through.readable.pipeThrough(withoutTaskUpdates((now) => turns.push(now.turns))).pipeTo(new WritableStream());
  const writer = through.writable.getWriter();
  const settle = async () => {
    for (let i = 0; i < 20; i++) await Promise.resolve();
  };
  const says = async (_meta: object) => {
    const params = { sessionId: "s", update: { sessionUpdate: "session_info_update", _meta } };
    await writer.write({ jsonrpc: "2.0", method: "session/update", params } as AnyMessage);
    await settle();
  };
  return {
    turns,
    status: (type: string) => says({ codex: { threadStatus: { type } } }),
    goal: (status?: string) => says({ jetbrains: { air: { goal: status ? { status } : null } } }),
    wait: async (ms: number) => (jest.advanceTimersByTime(ms), settle()),
  };
}

test("Codex works on until its goal is reached, also between two turns", async () => {
  const { turns, status, goal, wait } = listen();
  await status("active");
  await goal("active");
  await status("idle");
  await wait(1000);
  await status("active");
  await wait(10_000);
  await goal("complete");
  expect(turns).toEqual([1]);
  await status("idle");
  expect(turns).toEqual([1, 0]);
});

test("Codex rests when no turn follows, and at once when the goal is paused or gone", async () => {
  const { turns, status, goal, wait } = listen();
  await goal("active");
  await status("active");
  await status("idle");
  await wait(5000);
  expect(turns).toEqual([1, 0]);
  await status("active");
  await status("idle");
  await goal("paused");
  expect(turns).toEqual([1, 0, 1, 0]);
  await goal("active");
  await status("active");
  await status("idle");
  await goal();
  expect(turns).toEqual([1, 0, 1, 0, 1, 0]);
});

test("a turn of Codex without a goal is only the one that was asked for", async () => {
  const { turns, status } = listen();
  await status("active");
  await status("idle");
  expect(turns).toEqual([]);
});
