import { afterEach, beforeEach, expect, test } from "bun:test";
import type { SessionEntry, SessionUpdate } from "@veynode/protocol";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { lastWords, plain } from "./last-words";
import { Log } from "./log";

let home: string;
beforeEach(() => (home = mkdtempSync(join(tmpdir(), "veynode-words-"))));
afterEach(() => rmSync(home, { recursive: true, force: true }));

const says = (text: string, parentToolUseId?: string): SessionEntry => ({
  type: "update",
  update: {
    sessionUpdate: "agent_message_chunk",
    content: { type: "text", text },
    ...(parentToolUseId && { _meta: { claudeCode: { parentToolUseId } } }),
  },
});
const call: SessionEntry = {
  type: "update",
  update: { sessionUpdate: "tool_call", toolCallId: "t1", title: "Task", status: "in_progress" } as SessionUpdate,
};
const prompt: SessionEntry = { type: "prompt", content: [{ type: "text", text: "Go" }] };

test("the last words are the agent's own from their beginning, or why the turn failed until the next one", () => {
  const log = new Log(join(home, "events.jsonl"));
  const wordsAfter = (...entries: SessionEntry[]) => {
    for (const entry of entries) log.add({ seq: log.seq + 1, at: 0, ...entry });
    log.write();
    return lastWords(log);
  };
  expect(wordsAfter(prompt)).toBeUndefined();
  expect(wordsAfter(says("First. "), says("I look.\n"), says("\nThen I say."))).toBe("First. I look. Then I say.");
  expect(wordsAfter(call, says("Found it", "t1"))).toBe("First. I look. Then I say.");
  expect(wordsAfter(says("Done."), says(" All of it."))).toBe("Done. All of it.");
  expect(wordsAfter({ type: "disallow", id: "a" }, says(" It is out."))).toBe("Done. All of it. It is out.");
  expect(wordsAfter({ type: "error", message: "The limit\nis reached" })).toBe("The limit is reached");
  expect(wordsAfter({ type: "error", message: "Limit reached\n\nTry later.\n\nOr now." })).toBe(
    "Limit reached: Try later. Or now.",
  );
  expect(wordsAfter(prompt)).toBe("Done. All of it. It is out.");
});

test("markdown becomes one line of words, and names with underscores stay as they are", () => {
  const text = [
    "## Done",
    "",
    "- **Fixed** `a_b_c` in [link.ts](src/link.ts:12), see *here*",
    "1. snake_case_name",
    "```ts",
    "const a = 1",
    "```",
    "| Page | Size |",
    "|:--|--:|",
    "| Overview | 3 KB |",
  ].join("\n");
  expect(plain(text)).toBe(
    "Done Fixed a_b_c in link.ts, see here 1. snake_case_name const a = 1 Page · Size Overview · 3 KB",
  );
});
