import type { AnyMessage } from "@agentclientprotocol/sdk";

import { ANSWERED, SAID } from "./codex-line";

type Told = {
  sessionId?: string;
  toolCall?: { toolCallId?: string };
  update?: {
    sessionUpdate?: string;
    messageId?: string | null;
    content?: unknown;
    _meta?: { codex?: { threadStatus?: { type?: string } } } | null;
  };
};

/** What a chat gets as the person's words, though they did not write them in it. */
const ELSEWHERE = { veynode: { elsewhere: true } };
export const isElsewhere = ({ _meta }: { _meta?: unknown }): boolean =>
  (_meta as Partial<typeof ELSEWHERE> | undefined)?.veynode?.elsewhere === true;

/**
 * Makes of the texts of codex-line.ts what they stand for: the person's words, with a turn that the agent was not asked
 * for here, and the end of a question that was answered in another window.
 */
export function withElsewhere() {
  const works = new Set<string>();
  /** By the call that it is about. */
  const asked = new Map<string, string | number | null>();
  return new TransformStream<AnyMessage, AnyMessage>({
    transform(message, controller) {
      const { sessionId = "", update, toolCall } = ("params" in message ? (message.params ?? {}) : {}) as Told;
      const tell = (update: object) =>
        controller.enqueue({ jsonrpc: "2.0", method: "session/update", params: { sessionId, update } });
      const turn = { asyncTaskId: `elsewhere ${sessionId}` };
      if (toolCall?.toolCallId && "id" in message) asked.set(toolCall.toolCallId, message.id ?? null);
      const id = update?.sessionUpdate === "agent_message_chunk" ? (update.messageId ?? "") : "";
      if (id.startsWith(ANSWERED)) {
        const call = id.slice(ANSWERED.length);
        const requestId = asked.get(call);
        asked.delete(call);
        if (requestId !== undefined)
          controller.enqueue({ jsonrpc: "2.0", method: "$/cancel_request", params: { requestId } });
        return;
      }
      if (id.startsWith(SAID)) {
        if (!works.has(sessionId)) {
          works.add(sessionId);
          tell({ ...turn, sessionUpdate: "async_task_spawned", taskType: "turn" });
        }
        return tell({ ...update, sessionUpdate: "user_message_chunk", _meta: ELSEWHERE });
      }
      controller.enqueue(message);
      const status = update?._meta?.codex?.threadStatus?.type;
      if (status !== undefined && status !== "active" && works.delete(sessionId))
        tell({ ...turn, sessionUpdate: "async_task_state_update", state: "completed" });
    },
  });
}
