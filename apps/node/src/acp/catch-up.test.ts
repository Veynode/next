import type { SessionUpdate } from "@agentclientprotocol/sdk";
import type { SessionEntry } from "@veynode/protocol";
import { expect, test } from "bun:test";

import { Known } from "./catch-up";

const says = (messageId: string, text: string): SessionUpdate => ({
  sessionUpdate: "agent_message_chunk",
  messageId,
  content: { type: "text", text },
});
const asks = (messageId: string, text: string): SessionUpdate =>
  ({ ...says(messageId, text), sessionUpdate: "user_message_chunk" }) as SessionUpdate;
const calls = (toolCallId: string): SessionUpdate => ({
  sessionUpdate: "tool_call",
  toolCallId,
  title: "Run",
  status: "pending",
});
const ends = (toolCallId: string): SessionUpdate => ({
  sessionUpdate: "tool_call_update",
  toolCallId,
  status: "completed",
});
const entry = (update: SessionUpdate): SessionEntry => ({ type: "update", update });
const prompt = (text: string): SessionEntry => ({ type: "prompt", content: [{ type: "text", text }] });
const over: SessionEntry = { type: "turn_end", stopReason: "end_turn" };

const knownOf = (entries: SessionEntry[]) => {
  const known = new Known();
  for (const one of entries) known.add(one);
  return known;
};

test("what was streamed here is not told again, however it was cut into pieces", () => {
  const log = [
    prompt("hi"),
    entry(says("a", "Hel")),
    entry(says("a", "lo")),
    entry(calls("t")),
    entry(ends("t")),
    over,
  ];
  expect(knownOf(log).missing([asks("u", "hi"), says("a", "Hello\n"), calls("t"), ends("t")], false)).toEqual([]);
});

test("a turn that goes on elsewhere comes bit by bit, each once", () => {
  const known = knownOf([prompt("hi"), entry(says("a", "Hello")), over]);
  const history = [asks("u", "hi"), says("a", "Hello")];
  const next = (more: SessionUpdate[], works: boolean) => {
    history.push(...more);
    const news = known.missing(history, works);
    for (const one of news) known.add(one);
    return news;
  };
  // The same words as before are another prompt.
  expect(next([asks("v", "hi")], true)).toEqual([prompt("hi")]);
  expect(next([], true)).toEqual([]);
  expect(next([says("b", "Look"), calls("t")], true)).toEqual([entry(says("b", "Look")), entry(calls("t"))]);
  expect(next([ends("t"), says("b", ", done")], true)).toEqual([entry(ends("t")), entry(says("b", ", done"))]);
  expect(next([asks("w", "bye"), says("c", "Bye")], false)).toEqual([prompt("bye"), entry(says("c", "Bye")), over]);
});

test("a call that a turn here left open stays as it is, and a log with nothing in common is left alone", () => {
  const log = [prompt("hi"), entry(calls("t")), over];
  expect(knownOf(log).missing([asks("u", "hi"), calls("t"), ends("t")], false)).toEqual([]);
  expect(knownOf(log).missing([asks("x", "other"), says("y", "Other")], false)).toEqual([]);
});
