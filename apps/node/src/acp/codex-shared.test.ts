import type { AnyMessage } from "@agentclientprotocol/sdk";
import { expect, test } from "bun:test";

import { ANSWERED, SAID } from "./codex-line";
import { withElsewhere } from "./codex-shared";

const told = (update: object) => ({ method: "session/update", params: { sessionId: "one", update } });
const text = (messageId: string) =>
  told({ sessionUpdate: "agent_message_chunk", messageId, content: { type: "text", text: "Hello" } });
const status = (type: string) =>
  told({ sessionUpdate: "session_info_update", _meta: { codex: { threadStatus: { type } } } });

async function through(...messages: object[]) {
  const from = new ReadableStream<AnyMessage>({
    start(controller) {
      for (const message of messages) controller.enqueue({ jsonrpc: "2.0", ...message } as AnyMessage);
      controller.close();
    },
  });
  const all = (await Array.fromAsync(from.pipeThrough(withElsewhere()))) as { method: string; params: any }[];
  return all.map(({ method, params }) => params.update?.sessionUpdate ?? [method, params.requestId ?? params.toolCall]);
}

test("what was written in another window is the person's, in a turn that lasts until the agent rests", async () => {
  const heard = await through(text(`${SAID}1`), status("active"), text("answer"), status("idle"), status("idle"));
  expect(heard).toEqual([
    "async_task_spawned",
    "user_message_chunk",
    "session_info_update",
    "agent_message_chunk",
    "session_info_update",
    "async_task_state_update",
    "session_info_update",
  ]);
});

test("a question that was answered in another window is taken back", async () => {
  const toolCall = { toolCallId: "call" };
  const ask = { id: 5, method: "session/request_permission", params: { sessionId: "one", toolCall } };
  expect((await through(ask, text(`${ANSWERED}call`))).at(-1)).toEqual(["$/cancel_request", 5]);
});
