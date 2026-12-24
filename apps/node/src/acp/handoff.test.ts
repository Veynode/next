import { expect, test } from "bun:test";
import type { SessionEntry, SessionEvent, SessionUpdate } from "@veynode/protocol";

import { handoff } from "./handoff";

const log = (...entries: SessionEntry[]): SessionEvent[] =>
  entries.map((entry, i) => ({ seq: i + 1, at: i, ...entry }));
const update = (said: SessionUpdate): SessionEntry => ({ type: "update", update: said });
const says = (text: string, messageId?: string) =>
  update({ sessionUpdate: "agent_message_chunk", content: { type: "text", text }, ...(messageId && { messageId }) });
const prompt = (text: string): SessionEntry => ({ type: "prompt", content: [{ type: "text", text }] });
type Kept = { name: string; text: string };
const textOf = (events: SessionEvent[], kept: Kept[] = []) => {
  const block = handoff(events, ({ name, data }) => {
    kept.push({ name, text: Buffer.from(data, "base64").toString() });
    return `file:///${name}`;
  });
  return block?.type === "text" ? block.text : undefined;
};

test("another agent hears what was said and which steps were taken, in order", () => {
  const text = textOf(
    log(
      prompt("Fix the header"),
      says("I'll ", "a"),
      says("look.", "a"),
      update({ sessionUpdate: "tool_call", toolCallId: "t", title: "bun test" }),
      says("One fails.", "b"),
      update({ sessionUpdate: "tool_call_update", toolCallId: "t", status: "failed" }),
      { type: "question", requestId: "q", message: "Which one?", schema: { type: "object", properties: {} } },
      { type: "answer", requestId: "q", answer: { kind: "form", content: { which: "The first" } } },
      { type: "turn_end", stopReason: "cancelled" },
    ),
  );
  expect(text).toContain(
    [
      "Person:\nFix the header",
      "Agent:\nI'll look.",
      "- bun test (failed)",
      "Agent:\nOne fails.",
      "Agent:\nWhich one?",
      "Person:\nThe first",
      "- The person stopped the agent",
    ].join("\n\n"),
  );
});

test("what an agent without message ids says after its turn is a message of its own", () => {
  const text = textOf(
    log(prompt("Build it"), says("Done."), { type: "turn_end", stopReason: "end_turn" }, says("Built.")),
  );
  expect(text).toContain("Agent:\nDone.\n\nAgent:\nBuilt.");
});

test("of a long conversation the older steps are left out first, and all of it is in a file", () => {
  const steps = Array.from({ length: 1500 }, (_, i) =>
    update({ sessionUpdate: "tool_call", toolCallId: `${i}`, title: `step ${i} ${"x".repeat(100)}` }),
  );
  const kept: Kept[] = [];
  const text = textOf(log(prompt("The beginning"), says("Yes"), ...steps, prompt("The end")), kept)!;
  expect(text).toContain("Person:\nThe beginning\n\nAgent:\nYes\n\n…\n\n- step ");
  expect(text).toContain("- step 1499 ");
  expect(text).not.toContain("- step 0 ");
  expect(text).toEndWith("Person:\nThe end\n</veynode_context>");
  expect(text.length).toBeLessThan(61_000);
  expect(text).toContain("file:///conversation.md");
  expect(kept.map(({ name }) => name)).toEqual(["conversation.md"]);
  expect(kept[0]!.text).toContain("- step 0 ");
});

test("neither a long message nor many of the person's take the room of the others", () => {
  const many = Array.from({ length: 1000 }, (_, i) => prompt(`request ${i} ${"x".repeat(100)}`));
  const pasted = `first line ${"y".repeat(100_000)} last line`;
  const text = textOf(log(...many, says("The answer"), prompt(pasted)))!;
  expect(text).toContain("Agent:\nThe answer");
  expect(text).toContain("request 999 ");
  expect(text).not.toContain("request 0 ");
  expect(text).toContain("Person:\nfirst line y");
  expect(text).toContain("y last line");
  expect(text.length).toBeLessThan(61_000);
});

test("a picture is a file for the next agent", () => {
  const kept: Kept[] = [];
  const data = Buffer.from("pixels").toString("base64");
  const picture = { type: "image", mimeType: "image/svg+xml", data } as const;
  const text = textOf(log({ type: "prompt", content: [{ type: "text", text: "Like this" }, picture] }), kept);
  expect(text).toContain("Person:\nLike this\n[Picture: file:///picture.svg]");
  expect(kept).toEqual([{ name: "picture.svg", text: "pixels" }]);
});

test("where nothing was said there is nothing to hear", () => {
  expect(handoff(log({ type: "turn_end", stopReason: "end_turn" }), () => "")).toBeUndefined();
});
