import { expect, test } from "bun:test";

import { type ClaudeTaskNews, workflowAfter } from "./claude-workflow";

const phase = (index: number, title: string) => ({ type: "workflow_phase", index, title });
const agent = (index: number, more: object) => ({ type: "workflow_agent", index, label: `one ${index}`, ...more });
const news = (more: Partial<ClaudeTaskNews>): ClaudeTaskNews => ({
  subtype: "task_progress",
  task_id: "task",
  tool_use_id: "call",
  summary: "Count words",
  usage: { total_tokens: 0, duration_ms: 100 },
  ...more,
});

test("a workflow is what all its messages say, though each may have only a part of it", () => {
  const begins = workflowAfter(
    undefined,
    news({
      workflow_progress: [phase(1, "Count"), phase(2, "Sum up"), agent(1, { phaseIndex: 1, state: "start" })],
    }),
    1100,
  );
  expect(begins).toEqual({
    toolCallId: "call",
    title: "Count words",
    status: "running",
    startedAt: 1000,
    tokens: 0,
    phases: [
      { id: 1, title: "Count" },
      { id: 2, title: "Sum up" },
    ],
    agents: [{ id: 1, label: "one 1", state: "waiting", phase: 1 }],
  });
  const usage = { total_tokens: 900, duration_ms: 4000 };
  const goesOn = workflowAfter(
    begins,
    news({
      usage,
      workflow_progress: [
        agent(2, {
          phaseIndex: 1,
          state: "progress",
          startedAt: 1,
          lastToolName: "Bash",
          lastToolSummary: "echo\n two",
        }),
        agent(3, { phaseIndex: 1, state: "progress", startedAt: 1, lastToolName: "Read", lastToolSummary: "a.ts" }),
        agent(1, { phaseIndex: 1, state: "done", startedAt: 1, durationMs: 700, lastToolName: "Bash" }),
      ],
    }),
    5000,
  );
  expect(goesOn?.agents).toEqual([
    { id: 1, label: "one 1", state: "done", phase: 1, took: 700 },
    { id: 2, label: "one 2", state: "running", phase: 1, says: "echo two" },
    { id: 3, label: "one 3", state: "running", phase: 1, says: "Read a.ts" },
  ]);
  const ends = workflowAfter(
    goesOn,
    news({
      summary: "It failed",
      status: "failed",
      workflow_progress: [agent(3, { phaseIndex: 1, state: "error", startedAt: 1, error: "No such model" })],
    }),
    6000,
  );
  expect(ends).toMatchObject({ title: "Count words", status: "failed", startedAt: 1000, endedAt: 6000 });
  expect(ends?.phases).toHaveLength(2);
  expect(ends?.agents.at(-1)).toMatchObject({ state: "failed", says: "No such model" });
});

test("an agent that still ran when the workflow was stopped has not failed", () => {
  const why = (error: string) => ({ state: "error", startedAt: 1, durationMs: 0, error });
  const agents = [agent(1, why("No such model")), agent(2, why("Stopped because the workflow was stopped"))];
  // It says so before it says that the workflow was stopped.
  const before = workflowAfter(undefined, news({ workflow_progress: agents }), 0);
  const after = workflowAfter(before, news({ status: "stopped" }), 1);
  expect(after?.agents).toMatchObject([{ state: "failed", says: "No such model" }, { state: "waiting" }]);
  expect(after?.agents[1]).not.toHaveProperty("says");
});

test("other tasks are none, and one that is taken up again is another", () => {
  expect(workflowAfter(undefined, news({}), 0)).toBeUndefined();
  expect(workflowAfter(undefined, news({ status: "completed" }), 0)).toBeUndefined();
  const first = workflowAfter(undefined, news({ workflow_progress: [phase(1, "Count")] }), 0);
  const again = workflowAfter(first, news({ tool_use_id: "other", workflow_progress: [phase(1, "Again")] }), 0);
  expect(again).toMatchObject({ toolCallId: "other", phases: [{ title: "Again" }] });
});
