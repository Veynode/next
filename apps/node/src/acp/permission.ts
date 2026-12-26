import type { RequestPermissionRequest, RequestPermissionResponse } from "@agentclientprotocol/sdk";
import { ALWAYS_FOR_TASK, type Allowance } from "@veynode/protocol";
import type { PermissionOption, ScheduledTask, SessionEvent } from "@veynode/protocol";

import { REMOVE_SERVER } from "../mcp/marketplace-tools";
import { DELETE_CHATS } from "../mcp/person-tools";
import { STOP_RUNNING } from "../mcp/running-tools";
import { ASKING_TOOLS } from "../mcp/veynode";
import { allowanceOf, isAllowedBy, isOwnTool, kindOf } from "./asking";

type Asker = {
  isSideChat: boolean;
  /** Whether the person has chosen that Veynode says yes for them. */
  isBypassed: boolean;
  /** The task it is a run of. */
  task: Pick<ScheduledTask, "changes" | "allowed"> | undefined;
  /** Where it works. */
  folder: string;
};

type Decision =
  | Pick<RequestPermissionResponse, "outcome">
  /** What the person is asked. `allowance`: what `ALWAYS_FOR_TASK` allows, and `once` is then the answer to the agent. */
  | { offered: PermissionOption[]; allowance: Allowance | undefined; once: PermissionOption | undefined };

/**
 * What Veynode answers an agent in the person's name, or else what they are asked. The first rule that fits holds.
 * `before`: what the log has of the call.
 */
export function decide(
  { toolCall, options }: Pick<RequestPermissionRequest, "toolCall" | "options">,
  before: SessionEvent[],
  { isSideChat, isBypassed, task, folder }: Asker,
): Decision {
  // To begin with the work, after a plan: an agent may ask in spite of `ONLY_ANSWERS`.
  if (isSideChat && kindOf(toolCall, before) === "switch_mode") return { outcome: { outcome: "cancelled" } };
  const [once, another] = options.filter(({ kind }) => kind === "allow_once");
  const isOwn = (name: string) => isOwnTool(name, toolCall, before);
  // A run that may only read deletes nothing, so it does not wait for an answer to that either.
  const isNever = task?.changes === "never" && [DELETE_CHATS, REMOVE_SERVER, STOP_RUNNING].some(isOwn);
  const asksItself = () => ASKING_TOOLS.some(isOwn) && !isNever;
  // Which of two ways of it is the person's to say. A task that they let only read, also since the run began, stays so.
  const isAllowed = isBypassed && !another && task?.changes !== "never";
  if (once && !isSideChat && (isAllowed || asksItself()))
    return { outcome: { outcome: "selected", optionId: once.optionId } };
  if (task?.changes === "never") {
    const no = options.find(({ kind }) => kind === "reject_once");
    return { outcome: no ? { outcome: "selected", optionId: no.optionId } : { outcome: "cancelled" } };
  }
  // Which way of it, only the person can say.
  const allowance = task && once && !another ? allowanceOf(toolCall, before, folder) : undefined;
  const isKnown = task && isAllowedBy(task.allowed, allowance);
  if (once && !another && (task?.changes === "allowed" || isKnown))
    return { outcome: { outcome: "selected", optionId: once.optionId } };
  const offered: PermissionOption[] = task
    ? [
        // What the agent keeps itself would hold for every chat in the folder.
        ...options.filter(({ kind }) => kind !== "allow_always"),
        ...(allowance
          ? [{ optionId: ALWAYS_FOR_TASK, name: "Always for this task", kind: "allow_always" as const }]
          : []),
      ]
    : options;
  return { offered, allowance, once };
}
