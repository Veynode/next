import type { AnyMessage } from "@agentclientprotocol/sdk";
import { expect, test } from "bun:test";

import { withoutTaskUpdates } from "./claude-tasks";

test("the adapter's updates on tasks go no further, and say what else the agent still does", async () => {
  const counts: number[][] = [];
  const update = (update: object) => ({ jsonrpc: "2.0", method: "session/update", params: { update } }) as AnyMessage;
  const said = update({ sessionUpdate: "agent_message_chunk" });
  const messages = [
    update({ sessionUpdate: "async_task_spawned", asyncTaskId: "own", taskType: "turn" }),
    said,
    // In Claude Code's own list.
    update({ sessionUpdate: "async_task_spawned", asyncTaskId: "listed", taskType: "local_bash" }),
    update({ sessionUpdate: "async_task_state_update", asyncTaskId: "listed", state: "completed" }),
    update({ sessionUpdate: "async_task_spawned", asyncTaskId: "codex", taskType: "shell" }),
    update({ sessionUpdate: "async_task_progress", asyncTaskId: "codex" }),
    update({ sessionUpdate: "async_task_state_update", asyncTaskId: "own", state: "completed" }),
    update({ sessionUpdate: "async_task_state_update", asyncTaskId: "codex", state: "running" }),
    update({ sessionUpdate: "async_task_state_update", asyncTaskId: "codex", state: "stopped" }),
  ];
  const from = new ReadableStream<AnyMessage>({
    start(controller) {
      for (const message of messages) controller.enqueue(message);
      controller.close();
    },
  });
  const through = from.pipeThrough(withoutTaskUpdates(({ count, turns }) => counts.push([count, turns])));
  expect(await Array.fromAsync(through)).toEqual([said]);
  expect(counts).toEqual([
    [1, 1],
    [2, 1],
    [1, 0],
    [0, 0],
  ]);
});
