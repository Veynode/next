import { expect, test } from "bun:test";
import { type SessionEntry, type SessionUpdate, stepPicture, type ToolCallUpdate } from "@veynode/protocol";

import { Log } from "./log";
import { joined, outline } from "./outline";
import { logAfter, logBefore, logFrom, partStart, pick } from "./parts";

const log = (...entries: SessionEntry[]): Log => {
  const all = new Log("/nowhere/events.jsonl");
  entries.forEach((entry, i) => all.add({ seq: i + 1, at: 10 * (i + 1), ...entry }));
  return all;
};
const say = (text: string): SessionEntry => ({
  type: "update",
  update: { sessionUpdate: "agent_message_chunk", content: { type: "text", text } },
});
const call = (said: ToolCallUpdate, sessionUpdate: "tool_call" | "tool_call_update" = "tool_call_update") =>
  ({ type: "update", update: { sessionUpdate, ...said } as SessionUpdate }) satisfies SessionEntry;
const done = (toolCallId: string) => [
  call({ toolCallId, title: toolCallId, status: "in_progress" }, "tool_call"),
  call({ toolCallId, status: "completed" }),
];
const prompt = (text: string): SessionEntry => ({ type: "prompt", content: [{ type: "text", text }] });
const end: SessionEntry = { type: "turn_end", stopReason: "end_turn" };
/** The entries that a part of at least so many can begin with, for each length: those the page may get it from. */
const startsOf = (events: Log) => [
  ...new Set(Array.from({ length: events.length }, (_, i) => partStart(events, { size: i + 1 }) + 1)),
];

test("a part begins with a prompt, or with what the agent says after it did something", () => {
  const events = log(prompt("Go"), say("a"), say("b"), ...done("t"), ...done("u"), say("c"), end, prompt("On"), end);
  // 1: with the log. 2: said right after the prompt, but not in its row. 8: after the calls. 10: the next prompt.
  expect(startsOf(events)).toEqual([10, 8, 2, 1]);
});

test("nothing in a part is about something before it", () => {
  const child = { _meta: { claudeCode: { parentToolUseId: "task" } } };
  const events = log(
    prompt("Go"),
    say("a"),
    call({ toolCallId: "task", title: "Look", status: "in_progress" }, "tool_call"),
    prompt("Meanwhile"),
    say("b"),
    // Of the subagent that began before it.
    call({ toolCallId: "in it", title: "Read", ...child }, "tool_call"),
    prompt("And now"),
    say("c"),
    // The end of all that still ran.
    end,
    prompt("Last"),
  );
  expect(startsOf(events)).toEqual([10, 2, 1]);
});

test("what runs or waits in a turn that goes on is in its part, as its end is to come", () => {
  const before = [prompt("Go"), ...done("before"), end, prompt("On")];
  const running = call({ toolCallId: "t", title: "Build", status: "in_progress" }, "tool_call");
  expect(startsOf(log(...before, running, say("a")))).toEqual([5, 1]);
  const question: SessionEntry = { type: "question", requestId: "q", message: "Which?", schema: {} };
  expect(startsOf(log(...before, question, say("a")))).toEqual([5, 1]);
  const answer: SessionEntry = { type: "answer", requestId: "q", answer: { kind: "decline" } };
  expect(startsOf(log(...before, question, answer, say("a")))).toEqual([8, 5, 1]);
});

/** So many turns of three entries, more than what is given at once. */
const turns = Array.from({ length: 500 }, (_, i) => [prompt(`${i}`), ...done(`t${i}`), end]).flat();
const long = log(...turns);

test("a page gets the end of a long log, then what is before it, and nothing twice", () => {
  const { events, earlier } = logAfter(long, { after: 0, part: {} });
  expect(events.at(-1)?.seq).toBe(2000);
  expect(earlier).toEqual({ seq: 1401, at: 14010, running: false, promptAt: 13970 });
  const before = logBefore(long, 1401);
  expect([before.events[0]?.seq, before.events.at(-1)?.seq, before.earlier?.seq]).toEqual([801, 1400, 801]);
  const first = logBefore(long, 201);
  expect([first.events[0]?.seq, first.earlier]).toEqual([1, undefined]);
});

test("a page that let go of the end gets it back in parts, and nothing twice", () => {
  const { events, later } = logFrom(long, 202);
  expect([events[0]?.seq, events.at(-1)?.seq]).toEqual([202, 804]);
  expect(later).toEqual({ seq: 805, at: 8050, running: false, promptAt: 8010 });
  const last = logFrom(long, 1401);
  expect([last.events[0]?.seq, last.events.at(-1)?.seq, last.later]).toEqual([1401, 2000, undefined]);
});

test("the plan in a part is as it is by now, and that of the next turn is not", () => {
  const plan = (content: string): SessionEntry => ({
    type: "update",
    update: { sessionUpdate: "plan", entries: [{ content, priority: "medium", status: "pending" }] },
  });
  const work = Array.from({ length: 700 }, (_, i) => [...done(`w${i}`), say(`${i}`)]).flat();
  const events = log(prompt("a"), plan("first"), ...work, plan("last"), end, prompt("b"), plan("other"), end);
  const plans = logFrom(events, 1).events.filter((event) => event.type === "update" && "entries" in event.update);
  expect(plans.map(({ seq }) => seq)).toEqual([2, 2103]);
});

test("a part says what was answered after it", () => {
  const takeover: SessionEntry = {
    type: "takeover",
    requestId: "r",
    takeover: { task: "Sign in", reason: "", until: "" },
  };
  const answer = (requestId: string): SessionEntry => ({
    type: "answer",
    requestId,
    answer: { kind: "handed_back", done: true },
  });
  const events = log(prompt("a"), takeover, end, ...turns, answer("r"), answer("other"));
  const { events: part } = logBefore(events, 200);
  expect(part.filter(({ type }) => type === "answer").map(({ seq }) => seq)).toEqual([2004]);
});

test("a part has more in it where little is said between a lot that is done", () => {
  const some = (count: number, calls: number) =>
    log(
      ...Array.from({ length: count }, (_, i) => [
        prompt(`${i}`),
        ...Array(calls)
          .fill(done(`${i}`))
          .flat(),
        end,
      ]).flat(),
    );
  // 600 entries are six of these turns, and hardly more rows.
  expect(partStart(some(40, 49), {})).toBe(20 * 100);
  // But not without end.
  expect(partStart(some(10, 499), {})).toBe(4 * 1000);
});

test("a page that has some of it gets what is new, unless that is more than a part", () => {
  const seqs = ({ events, earlier }: ReturnType<typeof logAfter>) => [events[0]?.seq, earlier?.seq];
  expect(seqs(logAfter(long, { after: 1990, part: {} }))).toEqual([1991, undefined]);
  expect(seqs(logAfter(long, { after: 1400, part: {} }))).toEqual([1401, undefined]);
  expect(seqs(logAfter(long, { after: 900, part: {} }))).toEqual([1401, 1401]);
  // One whose reader is further up keeps what they see, and one of another version gets all.
  expect(seqs(logAfter(long, { after: 0, part: { from: 501 } }))).toEqual([501, 501]);
  expect(seqs(logAfter(long, { after: 0 }))).toEqual([1, undefined]);
  // It has what this log never had: it was put back to a day before.
  expect(seqs(logAfter(long, { after: 5000, part: {} }))).toEqual([1401, 1401]);
  // It was, and went on past the end that the page knows, which was at another time.
  expect(seqs(logAfter(long, { after: 1990, at: 19900, part: {} }))).toEqual([1991, undefined]);
  expect(seqs(logAfter(long, { after: 1990, at: 19905, part: {} }))).toEqual([1401, 1401]);
});

test("of what a page does not have it can ask for the files that changed, the pictures and the Apps", () => {
  const image = { type: "image" as const, data: "AA==", mimeType: "image/png" };
  const diff = [{ type: "diff" as const, path: "/w/a.ts", oldText: "a", newText: "b" }];
  const events = log(
    { type: "prompt", content: [image] },
    ...done("read"),
    call({ toolCallId: "edit", kind: "edit", title: "Edit a.ts" }, "tool_call"),
    call({ toolCallId: "edit", status: "completed", content: diff }),
    { type: "update", update: { sessionUpdate: "agent_message_chunk", content: image } },
    end,
    {
      type: "app",
      app: {
        id: "a",
        toolCallId: "read",
        title: "Prices",
        server: "shop",
        tool: "list",
        view: "ui://prices",
        input: {},
      },
    },
    { type: "prompt", content: [image] },
    call({ toolCallId: "look", title: "Take a picture" }, "tool_call"),
    call({ toolCallId: "look", status: "completed", content: [stepPicture(image)] }),
    call({ toolCallId: "other", title: "Look" }, "tool_call"),
    call({ toolCallId: "other", status: "completed", content: [{ type: "content", content: image }] }),
  );
  expect(pick(events, { before: 9, what: "edits" }).map(({ seq }) => seq)).toEqual([4, 5]);
  expect(pick(events, { before: 9, what: "pictures" }).map(({ seq }) => seq)).toEqual([1, 6]);
  // One in a step comes with all there is of the step. That of a tool which is not Veynode's is for the agent.
  expect(pick(events, { before: 14, what: "pictures" }).map(({ seq }) => seq)).toEqual([1, 6, 9, 10, 11]);
  expect(pick(events, { before: 9, what: "apps" }).map(({ seq }) => seq)).toEqual([8]);
});

test("a page that has a part of the log gets what the whole one has after it", () => {
  const begins = (toolCallId: string, _meta = {}) => call({ toolCallId, status: "in_progress", _meta }, "tool_call");
  const prints = (toolCallId: string) =>
    call({ toolCallId, _meta: { terminal_output_delta: { data: "a line\n".repeat(200) } } });
  // The call of an App goes on after the turn.
  const entries = [begins("a"), begins("b", { veynode: { app: "shop" } }), prints("a"), prints("b"), end, prints("a")];
  const events = entries.map((entry, i) => ({ seq: i + 1, at: 10 * (i + 1), ...entry }));
  for (const { seq: after } of events)
    expect(logAfter(log(...entries), { after }).events).toEqual(joined(outline(events, after)));
});
