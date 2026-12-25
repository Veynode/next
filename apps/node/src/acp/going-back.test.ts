import type { SessionEvent } from "@veynode/protocol";
import { expect, test } from "bun:test";

import { backTo, cursorBefore, type Replay } from "./going-back";

const prompt = (seq: number, text: string, again = false) =>
  ({
    seq,
    at: 0,
    type: "prompt",
    content: [{ type: "text", text }],
    ...(again && { again }),
  }) as unknown as SessionEvent;

/** Each message with its blocks. There is no place before the first. */
const replayOf = (...messages: string[][]): Replay =>
  messages.flatMap((blocks, i): Replay => [
    ...(i === 0
      ? []
      : [
          {
            sessionUpdate: "cursor_update" as const,
            cursorId: `c${i}`,
            capabilities: { rewind: {} },
            anchor: { type: "user_message", position: "before", messageId: `m${i}` },
          } as Replay[number],
        ]),
    ...blocks.map((text) => ({
      sessionUpdate: "user_message_chunk" as const,
      messageId: `m${i}`,
      content: { type: "text" as const, text },
    })),
  ]);

test("of messages that begin alike it is the one that was meant", () => {
  const back = backTo([prompt(1, "go on"), prompt(4, "go on"), prompt(7, "go on, please")], 4)!;
  expect(cursorBefore(replayOf(["go on"], ["go on"], ["go on, please"]), back)?.cursorId).toBe("c1");
});

test("a message is known by its own words, after what the agent was told of others", () => {
  const back = backTo([prompt(1, "one"), prompt(2, "two")], 2)!;
  const told = "<veynode_context>two</veynode_context>";
  expect(cursorBefore(replayOf(["one"], [told, "two"]), back)?.cursorId).toBe("c1");
});

test("nobody guesses when the agent has another number of such messages", () => {
  const back = backTo([prompt(1, "one"), prompt(2, "two")], 2)!;
  expect(cursorBefore(replayOf(["one"], ["two"], ["two"]), back)).toBeUndefined();
  expect(cursorBefore(replayOf(["two"]), back)).toBeUndefined();
  expect(cursorBefore([], back)).toBeUndefined();
});

test("a picture alone has no words to be known by", () => {
  expect(backTo([prompt(1, "one"), prompt(2, "")], 2)).toBeUndefined();
});
