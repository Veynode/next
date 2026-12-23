import type { AnyMessage } from "@agentclientprotocol/sdk";
import type { BackgroundTask } from "@veynode/protocol";

/**
 * What Claude Code does beside the conversation: commands and agents that go on after the turn. None of this is in
 * ACP. The list comes as Claude Code's own message, whole after every change. Only with the capability can a task be
 * stopped; the adapter then also tells of each task in updates that the SDK takes for broken ones.
 */
export const TASKS_CAPABILITY = { jetbrains: { air: { version: 1, capabilities: ["asyncTasks"] } } };
export const TASKS_WANTED = {
  claudeCode: { emitRawSDKMessages: [{ type: "system", subtype: "background_tasks_changed" }] },
};
export const STOP_TASK = "_session/async_task/stop";

/** The part of Claude Code's message that is used here (`SDKBackgroundTasksChangedMessage` in its SDK). */
export type ClaudeTask = { task_id: string; task_type: string; description: string; ambient?: boolean };

export const tasksOf = (tasks: ClaudeTask[]): BackgroundTask[] =>
  tasks
    // Those are no work, such as what waits for a file to change.
    .filter(({ ambient }) => !ambient)
    .map(({ task_id: id, task_type: type, description: title }) => {
      const kind = type === "local_bash" ? "command" : type.includes("agent") ? "agent" : "other";
      // The adapter stops neither agents nor monitors.
      return { id, title, kind, canStop: kind !== "agent" && !type.includes("monitor") };
    });

type TaskUpdate = { sessionUpdate?: unknown; asyncTaskId?: string; taskType?: string; state?: string };

/** What only these updates tell of: a turn that Claude Code begins by itself, and a command that Codex leaves running. */
const UNLISTED = new Set(["turn", "shell"]);
const ENDED = new Set(["completed", "failed", "stopped"]);

/** Leaves out the adapter's updates on tasks. `onUnlisted`: how many run that are in no list of the agent. */
export function withoutTaskUpdates(onUnlisted: (count: number) => void) {
  const open = new Set<string>();
  return new TransformStream<AnyMessage, AnyMessage>({
    transform(message, controller) {
      const { update } = ("params" in message ? (message.params ?? {}) : {}) as { update?: TaskUpdate };
      if (!String(update?.sessionUpdate).startsWith("async_task_")) return controller.enqueue(message);
      const { asyncTaskId: id = "", taskType = "", state = "" } = update ?? {};
      if (UNLISTED.has(taskType)) open.add(id);
      else if (!ENDED.has(state) || !open.delete(id)) return;
      onUnlisted(open.size);
    },
  });
}
