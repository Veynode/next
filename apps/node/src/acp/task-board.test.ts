import { afterEach, beforeEach, expect, jest, test } from "bun:test";
import type { BackgroundTask, Workflow } from "@veynode/protocol";

import { TaskBoard } from "./task-board";

/** What the log and the pages get, one after the other. */
let heard: string[];
let board: TaskBoard;

beforeEach(() => {
  jest.useFakeTimers();
  heard = [];
  board = new TaskBoard({
    log: (entry) => {
      const { veynode } = (entry.type === "update" && entry.update._meta) as { veynode: { workflow: Workflow } };
      heard.push(`log ${veynode.workflow.status}`);
    },
    tell: ({ tasks, endedTasks = [] }) => {
      const running = tasks.map(({ workflow }) => workflow?.tokens ?? "no workflow");
      heard.push(`told ${[...running, ...endedTasks.map(({ how }) => how)].join(", ")}`);
    },
    clean: (said) => said,
  });
});
afterEach(() => jest.useRealTimers());

const task: BackgroundTask = { id: "w", title: "Review", kind: "other", canStop: true };
const goes = (tokens: number, status?: string) =>
  board.hear({
    ...{ task_id: "w", tool_use_id: "call", summary: "Review", workflow_progress: [], ...(status && { status }) },
    usage: { total_tokens: tokens, duration_ms: 0 },
  });

test("the log has only how a workflow begins and ends, and pages are told what is between now and then", () => {
  board.set([task]);
  goes(1);
  expect(heard).toEqual(["told no workflow", "told 1", "log running"]);
  heard = [];
  goes(2);
  goes(3);
  jest.advanceTimersByTime(499);
  expect(heard).toEqual([]);
  jest.advanceTimersByTime(1);
  expect(heard).toEqual(["told 3"]);
  goes(4, "completed");
  board.set([]);
  expect(heard).toEqual(["told 3", "log completed", "told completed"]);
});

test("what was to be told in a moment is not told again after something newer", () => {
  board.set([task]);
  goes(1);
  goes(2);
  heard = [];
  board.set([task, { ...task, id: "other" }]);
  jest.advanceTimersByTime(1000);
  expect(heard).toEqual(["told 2, no workflow"]);
});

test("a workflow that is gone without a word was stopped, also when the chat ends", () => {
  board.set([task]);
  goes(1);
  heard = [];
  board.set([]);
  expect(heard).toEqual(["log stopped", "told stopped"]);
  expect(board.set([])).toBe(false);

  board.set([task]);
  board.hear({ task_id: "w", tool_use_id: "again", workflow_progress: [] });
  heard = [];
  board.close();
  board.close();
  expect(heard).toEqual(["log stopped"]);
});
