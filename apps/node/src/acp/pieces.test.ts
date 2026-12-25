import { afterEach, beforeEach, expect, jest, test } from "bun:test";
import type { SessionEntry } from "@veynode/protocol";

import { Hidden } from "../bench/hidden";
import { Pieces } from "./pieces";

let told: string[];
let pieces: Pieces;
const says = (text: string, of = "message", messageId = "m"): SessionEntry => ({
  type: "update",
  update: { sessionUpdate: `agent_${of as "message"}_chunk`, messageId, content: { type: "text", text } },
});
const prints = (data: string, more: object = {}): SessionEntry => ({
  type: "update",
  update: { sessionUpdate: "tool_call_update", toolCallId: "t", _meta: { terminal_output_delta: { data } }, ...more },
});
const end: SessionEntry = { type: "turn_end", stopReason: "end_turn" };

function textOf(entry: SessionEntry): string {
  if (entry.type !== "update") return entry.type;
  const { update } = entry;
  if (update.sessionUpdate === "tool_call_update")
    return `$ ${(update._meta!.terminal_output_delta as { data: string }).data}${update.status ? " (over)" : ""}`;
  return "content" in update && update.content && "text" in update.content
    ? `${update.sessionUpdate === "agent_thought_chunk" ? "? " : ""}${update.content.text}`
    : update.sessionUpdate;
}

beforeEach(() => {
  jest.useFakeTimers();
  told = [];
  const hidden = new Hidden();
  hidden.add("hunter2-secret");
  pieces = new Pieces(
    () => hidden,
    (entry) => told.push(textOf(entry)),
  );
});
afterEach(() => jest.useRealTimers());

test("what is held back comes before what is said next, and what a command prints meanwhile does not cut it", () => {
  for (const entry of [
    says("Is it", "thought"),
    says("It is hunt"),
    prints("KEY=hunter2"),
    says("er2-secret!"),
    prints("-secret\n", { status: "completed" }),
    end,
  ])
    pieces.add(entry);
  expect(told).toEqual(["? Is ", "? it", "It is ", "$ KEY=", "[hidden]", "!", "$ [hidden]\n (over)", "turn_end"]);
});

test("a secret does not go on in clear after a question, and a step of a subagent does not cut it", () => {
  const step = (parentToolUseId?: string): SessionEntry => ({
    type: "update",
    update: { sessionUpdate: "tool_call", toolCallId: "s", title: "Read", _meta: { claudeCode: { parentToolUseId } } },
  });
  for (const entry of [says("It is hunter2-"), step("task"), says("secret, "), says("or hunter2-se")])
    pieces.add(entry);
  expect(told.join("|")).toBe("It is |tool_call|[hidden]|, or ");
  told = [];
  pieces.add({ type: "permission", requestId: "r", toolCall: { toolCallId: "s" }, options: [] });
  for (const entry of [says("cret ok"), step()]) pieces.add(entry);
  expect(told.join("|")).toBe("hunter2-se|permission|[hidden] |ok|tool_call");
});

test("after a pause it is there without a word more, once", () => {
  pieces.add(says("Done"));
  expect(told).toEqual(["Do"]);
  jest.advanceTimersByTime(1000);
  pieces.add(end);
  expect(told).toEqual(["Do", "ne", "turn_end"]);
});
