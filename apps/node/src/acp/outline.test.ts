import { expect, test } from "bun:test";
import type { SessionEntry, SessionEvent, SessionUpdate, ToolCallUpdate } from "@veynode/protocol";
import { homedir } from "node:os";
import { join } from "node:path";

import { Log } from "./log";
import { isNamed, namedIn } from "./named-files";
import { callOf, joined, outline, outlineOf, wrote } from "./outline";

const LONG = "a line of a file\n".repeat(200);
const log = (...entries: SessionEntry[]): SessionEvent[] =>
  entries.map((entry, i) => ({ seq: i + 1, at: i, ...entry }));
/** What is in memory only is a log too. */
const logOf = (events: SessionEvent[]): Log => {
  const log = new Log("/nowhere/events.jsonl");
  for (const event of events) log.add(event);
  return log;
};
const call = (said: ToolCallUpdate, sessionUpdate: "tool_call" | "tool_call_update" = "tool_call_update") =>
  ({ type: "update", update: { sessionUpdate, ...said } as SessionUpdate }) satisfies SessionEntry;
const linkedTo = (log: Log, cwd: string, path: string) => isNamed(namedIn(log), cwd, path);
const text = (words: string) => [{ type: "content" as const, content: { type: "text" as const, text: words } }];
const printed = (data: string) => ({ _meta: { terminal_output_delta: { data } } });
const end: SessionEntry = { type: "turn_end", stopReason: "end_turn" };
const sizeOf = (events: SessionEvent[]) => JSON.stringify(events).length;

test("long texts are left out of the calls that have ended, and all of a call can be asked for", () => {
  const events = log(
    call({ toolCallId: "read", kind: "read", title: "Read a.ts", rawInput: { path: "a.ts" } }, "tool_call"),
    call({ toolCallId: "read", status: "completed", content: text(LONG), rawOutput: { text: LONG } }),
    call({
      toolCallId: "edit",
      kind: "edit",
      status: "completed",
      content: [{ type: "diff", path: "/w/a.ts", oldText: LONG, newText: `${LONG}one more` }],
    }),
    call({ toolCallId: "short", kind: "read", status: "completed", content: text("short") }),
  );
  const short = outline(events, 0);
  expect(sizeOf(short)).toBeLessThan(2000);
  expect(short[1]).toMatchObject({ update: { status: "completed", _meta: { veynode: { more: true } } } });
  expect(short[2]).toMatchObject({
    update: {
      content: [
        {
          path: "/w/a.ts",
          _meta: { veynode: { leftOut: { added: 1, removed: 0, before: LONG.length, after: LONG.length + 8 } } },
        },
      ],
    },
  });
  expect(short[3]).toEqual(events[3]!);
  expect(callOf(logOf(events), "read")).toEqual(events.slice(0, 2));
});

test("of a file it made, which OpenCode has only in the input, the diff is there without the text", () => {
  const rawInput = { filePath: "/w/a.ts", content: LONG };
  const events = log(
    call({ toolCallId: "w", kind: "edit", title: "write", status: "in_progress", rawInput }, "tool_call"),
    call({
      toolCallId: "w",
      status: "completed",
      locations: [{ path: "/w/a.ts" }],
      rawInput,
      content: text("Created file successfully"),
    }),
  );
  const short = outline(events, 0);
  expect(sizeOf(short)).toBeLessThan(1500);
  expect(short[1]).toMatchObject({
    update: {
      content: [{ type: "diff", path: "/w/a.ts", _meta: { veynode: { leftOut: { added: 200, removed: 0 } } } }],
      _meta: { veynode: { more: true } },
    },
  });
  expect(wrote(logOf(events), "/w", "/w/a.ts")).toBe(true);
});

test("a command that is the title of its call by the end is said once, and the summary of a long chat not at all", () => {
  const rawInput = { command: "bun test", description: "Run the tests" };
  const events = log(
    call({ toolCallId: "t", kind: "execute", title: "Terminal", rawInput }, "tool_call"),
    { type: "permission", requestId: "r", toolCall: { toolCallId: "t", title: "bun test", rawInput }, options: [] },
    call({ toolCallId: "t", status: "completed" }),
    call({ toolCallId: "o", kind: "execute", title: "Tests", status: "completed", rawInput }, "tool_call"),
    call({ toolCallId: "c", kind: "execute", title: "ls", rawInput: { command: "ls" } }, "tool_call"),
    call({ toolCallId: "c", title: "ls -la", status: "completed", rawInput: { command: "ls -la" } }),
    {
      type: "update",
      update: {
        sessionUpdate: "compaction_update",
        compactionId: "c",
        status: "completed",
        summary: [{ type: "text", text: LONG }],
      },
    },
  );
  const [first, asked, , other, wrong, corrected, summed] = outline(events, 0);
  const { description } = rawInput;
  expect(first).toMatchObject({ update: { rawInput: { description } } });
  expect(asked).toMatchObject({ toolCall: { rawInput: { description } } });
  expect(JSON.stringify([first, asked])).not.toContain("command");
  expect(other).toMatchObject({ update: { rawInput } });
  // Without the second one a page would stay with the first.
  expect([wrong, corrected]).toEqual(events.slice(4, 6));
  expect(summed).toMatchObject({ update: { compactionId: "c", status: "completed" } });
  expect(sizeOf([summed!])).toBeLessThan(200);
});

test("a file counts as written once its call has gone through", () => {
  const edits = (toolCallId: string, path: string, status: "completed" | "failed") =>
    call({ toolCallId, kind: "edit", status, content: [{ type: "diff", path, oldText: null, newText: "a" }] });
  const events = log(edits("a", "/tmp/a.ts", "completed"), edits("b", "/tmp/b.ts", "failed"));
  expect(["/tmp/a.ts", "/tmp/b.ts", "/tmp/c.ts"].filter((path) => wrote(logOf(events), "/w", path))).toEqual([
    "/tmp/a.ts",
  ]);
});

test("a file counts as linked to where the agent says so, also in pieces, and not where the person does", () => {
  const says = (words: string, sessionUpdate: "agent_message_chunk" | "agent_thought_chunk" = "agent_message_chunk") =>
    ({ type: "update", update: { sessionUpdate, content: { type: "text", text: words } } }) satisfies SessionEntry;
  const events = log(
    { type: "prompt", content: [{ type: "text", text: "[a](/tmp/a.png)" }] },
    says("[b](/tmp/b.png)", "agent_thought_chunk"),
    call({ toolCallId: "t" }, "tool_call"),
    says("Here: [c](/tm"),
    // What a subagent says meanwhile is a text of its own.
    {
      type: "update",
      update: {
        sessionUpdate: "agent_message_chunk",
        content: { type: "text", text: "[e](/tmp" },
        _meta: { claudeCode: { parentToolUseId: "t" } },
      },
    },
    says("p/c.png) and [d](../d.ts:12)"),
  );
  const files = ["/tmp/a.png", "/tmp/b.png", "/tmp/c.png", "/d.ts", "/tmp/e.png"];
  expect(files.filter((path) => linkedTo(logOf(events), "/w", path))).toEqual(["/tmp/c.png", "/d.ts"]);
});

test("a file counts as linked to however its link or its path in backticks is written", () => {
  const says = (words: string) =>
    log({ type: "update", update: { sessionUpdate: "agent_message_chunk", content: { type: "text", text: words } } });
  const isLinked = (words: string, path: string) => linkedTo(logOf(says(words)), "/w", path);
  for (const words of [
    "[a](file:///tmp/a.ts)",
    "[a](/tmp/a.ts:12-20)",
    "[a](/tmp/a.ts#L12)",
    "`/tmp/a.ts`",
    "`../tmp/a.ts:3`",
  ])
    expect([words, isLinked(words, "/tmp/a.ts")]).toEqual([words, true]);
  expect(isLinked("See `~/a 100%.md`", join(homedir(), "a 100%.md"))).toBe(true);
  for (const words of [
    "/tmp/a.ts",
    "```\n/tmp/a.ts\n```",
    "`cat /tmp/a.ts`",
    "[a](https://b.c/tmp/a.ts)",
    "[a](file://tmp/a.ts)",
    "`/tmp`",
  ])
    expect([words, isLinked(words, "/tmp/a.ts")]).toEqual([words, false]);
});

test("what still runs or waits, and a plan, stays whole", () => {
  const running = call({ toolCallId: "t", kind: "execute", title: "ls", content: text(LONG) }, "tool_call");
  const asks: SessionEntry = {
    type: "permission",
    requestId: "r",
    toolCall: { toolCallId: "e", content: text(LONG) },
    options: [],
  };
  const plan = call({ toolCallId: "p", kind: "switch_mode", status: "completed", content: text(LONG) }, "tool_call");
  const events = log(running, asks, plan);
  expect(outline(events, 0)).toEqual(events);
  expect(sizeOf(outline(log(running, asks, end), 0))).toBeLessThan(2000);
});

test("of what a command printed bit by bit the beginning is there, also for a page that has some of it", () => {
  const bits = Array.from({ length: 300 }, (_, i) => call({ toolCallId: "t", ...printed(`line ${i}\n`) }));
  const events = log(call({ toolCallId: "t", kind: "execute", title: "ls" }, "tool_call"), ...bits, end);
  const dataOf = (short: SessionEvent[]) =>
    short
      .map((event) =>
        event.type === "update"
          ? ((event.update._meta?.terminal_output_delta as { data: string } | undefined)?.data ?? "")
          : "",
      )
      .join("");
  const all = bits
    .map(({ update }) => (update._meta as { terminal_output_delta: { data: string } }).terminal_output_delta.data)
    .join("");
  expect(dataOf(outline(events, 0))).toBe(all.slice(0, 200));
  expect(dataOf(outline(events, 100))).toBe("");
  expect(outline(events, 100)[0]).toMatchObject({ seq: 101, update: { _meta: { veynode: { more: true } } } });
});

const says = (words: string, messageId?: string, kind: "message" | "thought" = "message") =>
  ({
    type: "update",
    update: { sessionUpdate: `agent_${kind}_chunk`, content: { type: "text", text: words }, messageId },
  }) as SessionEntry;

test("pieces of one text are one entry that says how far it goes, and other texts stay apart", () => {
  const events = log(says("a"), says("b"), says("c", undefined, "thought"), says("d", "m1"), says("e", "m1"), end);
  const short = joined(events);
  expect(short.map(({ seq, until }) => [seq, until])).toEqual([
    [1, 2],
    [3, undefined],
    [4, 5],
    [6, undefined],
  ]);
  expect(short[0]).toMatchObject({ at: 0, update: { content: { type: "text", text: "ab" } } });
  expect(short[2]).toMatchObject({ update: { messageId: "m1", content: { text: "de" } } });
  // What it was made of stays as it was.
  expect(events[0]).toMatchObject({ update: { content: { text: "a" } } });
  expect(events[0]!.until).toBeUndefined();
});

test("news of a call is as short as the whole log has it, though what makes it so came before", () => {
  const events = log(
    call({ toolCallId: "t", kind: "execute", title: "ls", status: "in_progress" }, "tool_call"),
    says("meanwhile"),
    call({ toolCallId: "t", ...printed(LONG) }),
    call({ toolCallId: "t", status: "completed" }),
  );
  expect(outlineOf(logOf(events), events.slice(2))).toEqual(outline(events, 2));
  expect(sizeOf(outlineOf(logOf(events), events.slice(2)))).toBeLessThan(800);
  expect(outlineOf(logOf(events.slice(0, 3)), events.slice(2, 3))).toEqual([events[2]!]);
});
