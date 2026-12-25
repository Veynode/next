import { expect, test } from "bun:test"
import {
  type Failure,
  inputOf,
  type SecretAsk,
  type SessionEntry,
  type SessionEvent,
  type SessionUpdate,
  stepPicture,
  type ToolCallContent,
  type ToolCallUpdate,
  toldCall,
  type ToolKind,
  writeSelection,
} from "@veynode/protocol"

import { picturesOf } from "./pictures"
import { rowsOf } from "./rows"
import {
  atRest,
  cutAfter,
  emptyTimeline,
  extend,
  follow,
  goesBack,
  lastApp,
  loosePictures,
  partOf,
  precede,
  type Timeline,
  wholeOf,
  waits,
} from "./timeline"
import { commandOf } from "./ToolStep"

/* The updates are cut from recorded sessions of Claude Code and Codex. */

const log = (...entries: SessionEntry[]): SessionEvent[] =>
  entries.map((entry, i) => ({ seq: i + 1, at: 1000 * (i + 1), ...entry }))
const update = (said: SessionUpdate): SessionEntry => ({ type: "update", update: said })
const say = (text: string, messageId: string | null = "m1") =>
  update({ sessionUpdate: "agent_message_chunk", messageId, content: { type: "text", text } })
const prompt: SessionEntry = { type: "prompt", content: [{ type: "text", text: "Fix the test" }] }
const end: SessionEntry = { type: "turn_end", stopReason: "end_turn" }
const read = (...entries: SessionEntry[]): Timeline => extend(emptyTimeline, log(...entries))
const kinds = ({ items }: Timeline) => items.map(({ kind }) => kind)

test("a prompt has its pictures and files beside its words", () => {
  const content = [
    { type: "text" as const, text: "Compare them" },
    { type: "image" as const, data: "AA==", mimeType: "image/png" },
    { type: "resource_link" as const, uri: "file:///files/a/prices.xlsx", name: "prices.xlsx", size: 48_200 },
  ]
  expect(read({ type: "prompt", content }).items).toMatchObject([
    {
      kind: "prompt",
      text: "Compare them",
      images: [{ data: "AA==", mimeType: "image/png" }],
      files: [{ name: "prices.xlsx", size: 48_200 }],
    },
  ])
})

test("a step has the pictures of Veynode's own tools, also once it has ended, and not those of others", () => {
  const image = { type: "image" as const, data: "AA==", mimeType: "image/png" }
  const ended = (toolCallId: string, content: ToolCallContent[]) => [
    update({ sessionUpdate: "tool_call", toolCallId, title: "Look", content }),
    update({ sessionUpdate: "tool_call_update", toolCallId, status: "completed" }),
  ]
  const timeline = read(...ended("own", [stepPicture(image)]), ...ended("other", [{ type: "content", content: image }]))
  expect(timeline.items.map((item) => item.kind === "tool" && item.pictures)).toEqual([
    [{ data: "AA==", mimeType: "image/png", named: undefined }],
    undefined,
  ])
  expect(picturesOf(timeline).map(({ id }) => id)).toEqual(["own.0"])
})

test("what a command printed goes to the command, also in a message of its own", () => {
  const said = (text: string): SessionEntry => ({ type: "prompt", content: [{ type: "text", text }] })
  const printed = "<bash-stdout>a\nb</bash-stdout><bash-stderr></bash-stderr>"
  const { items } = read(said("<bash-input>ls</bash-input>"), end, said(printed), end, said(printed), end)
  expect(items).toMatchObject([
    { text: "", files: [{ name: "ls", ran: { command: "ls", output: "a\nb" } }] },
    // Of nothing that was run.
    { text: "", files: [{ name: "Output", ran: { command: "", output: "a\nb" } }] },
  ])
})

test("chunks become one message, and what comes between them divides it", () => {
  const timeline = read(
    prompt,
    say("The bug "),
    say("is here."),
    update({ sessionUpdate: "tool_call", toolCallId: "t", title: "Read math.ts", kind: "read" }),
    say(" Fixed."),
    say("Next", "m2"),
  )
  expect(timeline.items).toMatchObject([
    { kind: "prompt", text: "Fix the test" },
    { kind: "text", text: "The bug is here." },
    { kind: "tool", title: "Read math.ts" },
    { kind: "text", text: " Fixed." },
    { kind: "text", text: "Next" },
  ])
  expect(timeline.running).toBe(true)
})

test("the log can come in parts, twice, and in one piece: the timeline is the same", () => {
  const events = log(prompt, say("a"), say("b"), end)
  const whole = extend(emptyTimeline, events)
  const parts = extend(extend(emptyTimeline, events.slice(0, 3)), events.slice(1))
  expect(parts).toEqual(whole)
  expect(whole).toMatchObject({ seq: 4, running: false })
})

test("an item that did not change stays the same object", () => {
  const before = read(prompt, say("a"))
  const after = extend(before, [{ seq: 3, at: 1, ...say("b") }])
  expect(after.items[0]).toBe(before.items[0]!)
  expect(after.items[1]).not.toBe(before.items[1]!)
  expect(before.items[1]).toMatchObject({ text: "a" })
})

test("a thought lasts until something else begins", () => {
  const think = (text: string) => update({ sessionUpdate: "agent_thought_chunk", content: { type: "text", text } })
  expect(read(prompt, think("Hm"), think("m"), say("Yes")).items[1]).toMatchObject({
    kind: "thought",
    text: "Hmm",
    startedAt: 2000,
    endedAt: 4000,
  })
})

test("Claude's command: the output replaces what there was, and the exit code comes last", () => {
  const { items } = read(
    prompt,
    update({ sessionUpdate: "tool_call", toolCallId: "t", title: "Terminal", kind: "execute", status: "pending" }),
    update({
      sessionUpdate: "tool_call_update",
      toolCallId: "t",
      title: "bun test",
      rawInput: { command: "bun test", description: "Run the tests" },
    }),
    update({ sessionUpdate: "tool_call_update", toolCallId: "t", _meta: { terminal_output: { data: "1 pa" } } }),
    update({ sessionUpdate: "tool_call_update", toolCallId: "t", _meta: { terminal_output: { data: "1 pass" } } }),
    update({
      sessionUpdate: "tool_call_update",
      toolCallId: "t",
      status: "completed",
      _meta: { terminal_exit: { exit_code: 0 } },
    }),
  )
  expect(items[1]).toMatchObject({
    title: "bun test",
    command: "bun test",
    purpose: "Run the tests",
    output: "1 pass",
    exitCode: 0,
  })
})

test("a call that has ended is drawn the same from what a page is told of it", () => {
  const drawn = (kind: ToolKind, title: string, whole: ToolCallUpdate[]) => {
    const itemOf = (calls: ToolCallUpdate[]) =>
      read(...calls.map((said) => update({ sessionUpdate: "tool_call_update", ...said }))).items[0]
    const commands = new Set(whole.flatMap(({ rawInput }) => inputOf(rawInput).command ?? []))
    const told = whole.map((said) => toldCall(said, { kind, title, commands }))
    expect(JSON.stringify(told).length).toBeLessThan(JSON.stringify(whole).length)
    const [all, short] = [itemOf(whole), itemOf(told)]
    if (all?.kind !== "tool" || short?.kind !== "tool") throw new Error("It is no step")
    expect(commandOf(short)).toBe(commandOf(all))
    expect({ ...short, command: undefined }).toEqual({ ...all, command: undefined })
    return short
  }
  const claudeCode = { toolName: "Bash", parentToolUseId: "agent" }
  const step = drawn("execute", "bun test", [
    { toolCallId: "t", kind: "execute", title: "Terminal", status: "pending", _meta: { claudeCode } },
    // Only the first one says the kind.
    {
      toolCallId: "t",
      title: "bun test",
      rawInput: { command: "bun test", description: "Run the tests", timeout: 1000 },
      _meta: { claudeCode, terminal_info: { terminal_id: "t" } },
    },
    { toolCallId: "t", _meta: { terminal_output: { data: "1 pass", terminal_id: "t" } } },
    { toolCallId: "t", status: "completed", _meta: { terminal_exit: { exit_code: 0, signal: null } } },
  ])
  expect(step).toMatchObject({ parent: "agent", purpose: "Run the tests", output: "1 pass", exitCode: 0 })
  // The agent corrected it while the call was prepared.
  drawn("execute", "ls -la", [
    { toolCallId: "c", kind: "execute", title: "ls", rawInput: { command: "ls", timeout: 1000 } },
    { toolCallId: "c", title: "ls -la", rawInput: { command: "ls -la", timeout: 1000 } },
    { toolCallId: "c", status: "completed" },
  ])
  const rawInput = { command: "tail -f log", description: "Errors in the log", persistent: true }
  drawn("other", "Monitor", [{ toolCallId: "m", kind: "other", title: "Monitor", rawInput, status: "completed" }])
})

test("Codex's command: the output is added to what there was, and its shell is not shown", () => {
  const { items } = read(
    update({
      sessionUpdate: "tool_call",
      toolCallId: "t",
      title: "bun test",
      kind: "execute",
      rawInput: { command: "/bin/zsh -lc 'bun test'" },
    }),
    update({ sessionUpdate: "tool_call_update", toolCallId: "t", _meta: { terminal_output_delta: { data: "1 pa" } } }),
    update({ sessionUpdate: "tool_call_update", toolCallId: "t", _meta: { terminal_output_delta: { data: "ss" } } }),
  )
  expect(items[0]).toMatchObject({ output: "1 pass", command: undefined })
})

const options = [
  { optionId: "allow-once", name: "Yes", kind: "allow_once" as const },
  { optionId: "reject", name: "No", kind: "reject_once" as const },
]
const ask: SessionEntry = {
  type: "permission",
  requestId: "r",
  toolCall: { toolCallId: "t", title: "Edit math.ts", kind: "edit" },
  options,
}

test("a permission request is part of its tool call, known or not", () => {
  const call = update({ sessionUpdate: "tool_call", toolCallId: "t", title: "Edit", kind: "edit" })
  for (const timeline of [read(prompt, call, ask), read(prompt, ask)]) {
    expect(kinds(timeline)).toEqual(["prompt", "tool"])
    expect(timeline.items[1]).toMatchObject({ title: "Edit math.ts", ask: { requestId: "r", options } })
  }
})

test("what was answered stays with the request", () => {
  const answered = (answer: Extract<SessionEntry, { type: "answer" }>["answer"]) =>
    read(ask, { type: "answer", requestId: "r", answer }).items[0]
  expect(answered({ kind: "option", optionId: "allow-once" })).toMatchObject({ ask: { answer: "allowed" } })
  expect(answered({ kind: "option", optionId: "reject" })).toMatchObject({ ask: { answer: "declined" } })
  expect(answered({ kind: "cancelled" })).toMatchObject({ ask: { answer: "cancelled" } })
})

test("a question has its fields, then its answer", () => {
  const question: SessionEntry = {
    type: "question",
    requestId: "q",
    toolCallId: "t",
    message: "Please answer the following questions.",
    schema: {
      type: "object",
      required: ["question_0"],
      properties: {
        question_0: {
          type: "string",
          title: "License",
          description: "Which license should the project use?",
          oneOf: [{ const: "MIT", title: "MIT" }],
        },
        question_1: { type: "array", title: "Extras", items: { anyOf: [{ const: "CI", title: "CI workflow" }] } },
        question_1_custom: { type: "string", title: "Other" },
      },
    },
  }
  const { items } = read(question, {
    type: "answer",
    requestId: "q",
    answer: { kind: "form", content: { question_0: "MIT" } },
  })
  expect(items[0]).toMatchObject({
    fields: [
      { name: "question_0", type: "choice", required: true, choices: [{ value: "MIT", label: "MIT" }] },
      { name: "question_1", type: "choices", required: false, choices: [{ value: "CI", label: "CI workflow" }] },
      { name: "question_1_custom", type: "text", label: "Other" },
    ],
    answer: { question_0: "MIT" },
  })
})

test("a failure of a kind that this version does not know says what the node says of it", () => {
  const failure = { kind: "of_tomorrow", agent: "Claude" } as unknown as Failure
  const { items } = read(prompt, { type: "error", message: "Out of paper", failure })
  expect(items[1]).toMatchObject({ kind: "notice", tone: "error", title: "Out of paper" })
})

test("words after the end of a turn are a message of their own, also from an agent without message ids", () => {
  const { items } = read(prompt, say("Done.", null), end, say("Build ", null), say("finished.", null), end)
  expect(items.map((item) => item.kind === "text" && item.text)).toEqual([false, "Done.", "Build finished."])
})

test("a plan changes where it stands, and the next turn has its own", () => {
  const plan = (status: "pending" | "completed") =>
    update({ sessionUpdate: "plan", entries: [{ content: "Fix it", priority: "medium", status }] })
  const timeline = read(prompt, plan("pending"), say("On it"), plan("completed"), end, prompt, plan("pending"))
  expect(kinds(timeline)).toEqual(["prompt", "plan", "text", "prompt", "plan"])
  expect(timeline.items[1]).toMatchObject({ entries: [{ status: "completed" }] })
})

test("what the person does by hand waits beyond the turn, until they say how it went", () => {
  const takeover = { task: "Sign in", reason: "It is yours", until: "It opens" }
  const asked = ["a", "b", "c", "d", "e", "f"].map((requestId) => ({ type: "takeover" as const, requestId, takeover }))
  const back = (requestId: string, done: boolean): SessionEntry => ({
    type: "answer",
    requestId,
    answer: { kind: "handed_back", done },
  })
  const skipped: SessionEntry = { type: "answer", requestId: "c", answer: { kind: "decline" } }
  const refused: SessionEntry = { type: "answer", requestId: "e", answer: { kind: "decline", refused: true } }
  const ended: SessionEntry = {
    type: "answer",
    requestId: "d",
    answer: { kind: "handed_back", done: true, ended: true },
  }
  const { items } = read(prompt, ...asked, end, back("a", true), back("b", false), skipped, ended, refused)
  expect(items.slice(1).map((item) => item.kind === "takeover" && item.answer)).toEqual([
    "done",
    "failed",
    "skipped",
    "ended",
    "declined",
    undefined,
  ])
})

test("a secret waits beyond the turn, until it is in its place or not", () => {
  const secret: SecretAsk = { what: "Key", reason: "", place: { kind: "file", path: ".env", name: "KEY" } }
  const asked = ["a", "b", "c", "d"].map((requestId) => ({ type: "secret" as const, requestId, secret }))
  const given = (requestId: string, done: boolean): SessionEntry => ({
    type: "answer",
    requestId,
    answer: { kind: "given", done },
  })
  const skipped: SessionEntry = { type: "answer", requestId: "c", answer: { kind: "decline" } }
  const { items } = read(prompt, ...asked, end, given("a", true), given("b", false), skipped)
  expect(items.slice(1).map((item) => item.kind === "secret" && item.answer)).toEqual([
    "done",
    "failed",
    "skipped",
    undefined,
  ])
  expect(waits(items.at(-1)!)).toBe(true)
})

test("a subagent's work belongs to the call that started it and does not divide the agent's words", () => {
  const _meta = { claudeCode: { parentToolUseId: "task" } }
  const timeline = read(
    update({ sessionUpdate: "tool_call", toolCallId: "task", title: "Find the bug", kind: "think" }),
    say("While it "),
    update({ sessionUpdate: "tool_call", toolCallId: "t", title: "Read math.ts", kind: "read", _meta }),
    say("looks"),
  )
  expect(timeline.items).toMatchObject([{ id: "task" }, { text: "While it looks" }, { id: "t", parent: "task" }])
})

test("the end of a turn stops what still ran, and says so when it is not the usual end", () => {
  const call = update({ sessionUpdate: "tool_call", toolCallId: "t", title: "Sleep", status: "in_progress" })
  expect(read(prompt, call, end).items).toMatchObject([{}, { status: "stopped" }])
  const stopped = read(prompt, call, { type: "turn_end", stopReason: "cancelled" })
  expect(stopped.items.at(-1)).toMatchObject({ kind: "notice", title: "Stopped" })
  const failed = update({ sessionUpdate: "tool_call_update", toolCallId: "t", status: "failed" })
  const both = read(prompt, call, failed, { type: "turn_end", stopReason: "cancelled" })
  expect(both.items[1]).toMatchObject({ status: "stopped" })
  const broken = read(prompt, { type: "error", message: "Claude Code is not signed in." })
  expect(broken).toMatchObject({ running: false, items: [{}, { kind: "notice", tone: "error" }] })
})

test("a summary of the context keeps its numbers, and does not run on after its turn", () => {
  const summing = (status: "in_progress" | "completed", numbers?: object) =>
    update({
      sessionUpdate: "compaction_update",
      compactionId: "c",
      status,
      _meta: { jetbrains: { air: { contextCompaction: { version: 1, ...numbers } } } },
    })
  const begun = summing("in_progress")
  const done = summing("completed", { preTokens: 369_039, postTokens: 18_284 })
  expect(read(prompt, begun).items[1]).toMatchObject({ summary: "running", startedAt: 2000 })
  // Told again, it goes on since then.
  expect(read(prompt, begun, begun).items[1]).toMatchObject({ summary: "running", startedAt: 2000 })
  const { items } = read(prompt, begun, done, summing("completed"))
  expect(items).toMatchObject([{}, { summary: "done", detail: "369K → 18K" }])
  expect(read(prompt, begun, end).items[1]).toMatchObject({ summary: undefined })
  const _meta = { jetbrains: { air: { contextCompaction: { version: 1 } } } }
  const codex = update({ sessionUpdate: "tool_call", toolCallId: "t", title: "Compact conversation", _meta })
  // As the node sends it once it is over.
  const told = toldCall(
    { toolCallId: "t", status: "completed", _meta },
    { kind: "think", title: undefined, commands: new Set() },
  )
  const over = update({ sessionUpdate: "tool_call_update", ...told })
  expect(read(prompt, codex, over).items).toMatchObject([{}, { kind: "notice", summary: "done" }])
})

test("what was said last in a turn keeps when that ended", () => {
  const at = ({ items }: Timeline) => items.map((item) => ("turnEndedAt" in item ? item.turnEndedAt : undefined))
  const agent: SessionEntry = { type: "agent", agent: "codex", name: "Codex" }
  const events = log(prompt, say("One"), end, agent, prompt, say("Two"))
  const whole = extend(emptyTimeline, events)
  // Another agent goes on after it, and the turn that runs has no end yet.
  expect(at(whole)).toEqual([undefined, 3000, undefined, undefined, undefined])
  expect(at(atRest(whole))).toEqual(at(whole))
  expect(at(read(prompt, say("One"), { type: "turn_end", stopReason: "cancelled" }))).toEqual([
    undefined,
    undefined,
    3000,
  ])
  expect(at(read(prompt, say("One"), { type: "error", message: "Gone" }))).toEqual([undefined, undefined, 3000])
  // The end of a turn whose words were left out is not that of the words before them.
  const two = [prompt, say("One"), say("Two", "m2")]
  const cut = extend(cutAfter(read(...two), 2), log(...two, end))
  expect(at(cut)).toEqual([undefined, undefined])
  expect(cut.cut).toMatchObject([{ text: "Two", turnEndedAt: 4000 }])
  // Nor does a subagent that works on have it.
  const child = update({
    sessionUpdate: "agent_message_chunk",
    messageId: "c",
    content: { type: "text", text: "Found" },
    _meta: { claudeCode: { parentToolUseId: "task" } },
  })
  expect(at(read(prompt, say("One"), child, end))).toEqual([undefined, 4000, undefined])
})

test("a turn that failed can go on while nothing came after it, and then nothing is said of it any more", () => {
  const failure = { kind: "limit" as const, agent: "Claude Code", words: "Weekly limit" }
  const failed: SessionEntry = { type: "error", message: "Weekly limit", failure }
  const fails = (...entries: SessionEntry[]) => rowsOf(read(prompt, ...entries)).map((row) => row.fails === true)
  expect(fails(failed)).toEqual([false, true])
  expect(fails(failed, prompt, say("Done"), end)).toEqual([false, false, false, false])
  expect(fails({ type: "turn_end", stopReason: "cancelled" })).toEqual([false, false])
  const again: SessionEntry = { type: "prompt", content: [], again: true }
  expect(fails(failed, again)).toEqual([false])
  expect(read(prompt, failed, again).running).toBe(true)
  expect(fails(failed, again, failed)).toEqual([false, true])
})

test("a tool that is only named says which file it is about", () => {
  const call = { toolCallId: "t", kind: "edit" as const }
  const item = read(
    prompt,
    update({ ...call, sessionUpdate: "tool_call", title: "write", locations: [] }),
    update({ ...call, sessionUpdate: "tool_call_update", title: "write", locations: [{ path: "/app/oc.txt" }] }),
    update({ ...call, sessionUpdate: "tool_call_update", status: "completed" }),
  ).items[1]
  expect(item).toMatchObject({ title: "Write /app/oc.txt", status: "completed" })
})

test("a file that was made is a diff, also when the agent only says what it wrote", () => {
  const wrote = (result: string) =>
    read(
      prompt,
      update({
        sessionUpdate: "tool_call",
        toolCallId: "t",
        title: "write",
        kind: "edit",
        locations: [{ path: "/app/oc.txt" }],
        rawInput: { path: "/app/oc.txt", content: "hi\n" },
      }),
      update({
        sessionUpdate: "tool_call_update",
        toolCallId: "t",
        status: "completed",
        content: [{ type: "content", content: { type: "text", text: result } }],
      }),
    ).items[1]
  expect(wrote("Created file successfully: oc.txt")).toMatchObject({
    content: [{ type: "diff", path: "/app/oc.txt", newText: "hi\n" }],
  })
  expect(wrote("Wrote file successfully: oc.txt")).toMatchObject({ content: [{ type: "content" }] })
})

const priceApp = {
  id: "a1",
  server: "prices",
  tool: "preview",
  title: "Price preview",
  view: "v",
  input: { discount: 20 },
}
const shown = (toolCallId?: string): SessionEntry => ({ type: "app", app: { ...priceApp, toolCallId } })
const returned: SessionEntry = { type: "app_result", appId: "a1", result: { content: [] } }

test("an App stands in the place of the call that brought it, whichever came first", () => {
  const call = update({ sessionUpdate: "tool_call", toolCallId: "t", title: "prices: preview" })
  const done = update({ sessionUpdate: "tool_call_update", toolCallId: "t", status: "completed" })
  for (const entries of [
    [prompt, call, shown("t"), returned, done, end],
    [prompt, shown("t"), call, done, returned, end],
  ]) {
    const { items } = read(...entries)
    expect(items).toHaveLength(2)
    expect(items[1]).toMatchObject({
      id: "t",
      status: "completed",
      app: { id: "a1", title: "Price preview", server: "prices", input: { discount: 20 }, result: { content: [] } },
    })
  }
})

test("an App of a call nobody named has a place of its own", () => {
  expect(read(prompt, shown(), returned, end).items[1]).toMatchObject({
    id: "a1",
    status: "completed",
    app: { id: "a1", call: { id: "a1" } },
  })
  const failed: SessionEntry = { type: "app_result", appId: "a1", result: null }
  expect(read(prompt, shown(), failed).items[1]).toMatchObject({ status: "failed", app: { result: null } })
})

test("the last App may run in the conversation, once its tool is done", () => {
  const second: SessionEntry = { type: "app", app: { ...priceApp, id: "a2", toolCallId: "a2" } }
  expect(lastApp(read(prompt, shown("t")))).toBeUndefined()
  expect(lastApp(read(prompt, shown("t"), returned))).toMatchObject({ id: "a1" })
  // The one before has had its time, also while the next one still works.
  expect(lastApp(read(prompt, shown("t"), returned, second))).toBeUndefined()
  expect(lastApp(read(prompt, shown("t"), returned, second, { ...returned, appId: "a2" }))).toMatchObject({ id: "a2" })
  expect(lastApp(read(prompt, shown("t"), { ...returned, result: { isError: true, content: [] } }))).toBeUndefined()
  // A reader further up, for whom the page has let go of the end: it does not start one from up there instead.
  const all = read(prompt, shown("t"), returned, second, { ...returned, appId: "a2" }, say("One"), say("Two"))
  expect(lastApp(cutAfter(all, 2))).toMatchObject({ id: "a2" })
})

test("an App that the person opened does not run in the conversation, nor end the one that does", () => {
  const own: SessionEntry = { type: "app", app: { ...priceApp, id: "a2" } }
  const opened = [own, { ...returned, appId: "a2" }] satisfies SessionEntry[]
  expect(lastApp(read(prompt, end, ...opened))).toBeUndefined()
  const all = read(prompt, shown("t"), returned, end, ...opened)
  expect(lastApp(all)).toMatchObject({ id: "a1" })
  expect(lastApp(cutAfter(all, 1))).toMatchObject({ id: "a1" })
})

test("an App opened for a file has no card, however often, and its tab still finds it", () => {
  const opened = (id: string): SessionEntry => ({ type: "app", app: { ...priceApp, id, file: "/work/a.prc" } })
  const all = read(prompt, say("One"), end, opened("a2"), opened("a3"))
  expect(all.items.flatMap((item) => (item.kind === "tool" && item.app ? [item.app.id] : []))).toEqual(["a2", "a3"])
  expect(rowsOf(all).map(({ item }) => item.kind)).toEqual(["prompt", "text"])
})

test.each([{ app: "a1" }, { server: "dice" }])("what %p asks outlives the turn, but not the node", (veynode) => {
  const toolCall = { toolCallId: "x", title: "Price preview: Apply", _meta: { veynode } }
  const asks: SessionEntry = { type: "permission", requestId: "r", toolCall, options: [] }
  expect(read(prompt, asks, end).items[1]).toMatchObject({ status: "running", ask: { requestId: "r" } })
  expect(read(prompt, asks, { type: "error", message: "Restarted" }).items[1]).toMatchObject({ status: "stopped" })
  const back: SessionEntry = { type: "answer", requestId: "r", answer: { kind: "cancelled" } }
  const failed = update({ sessionUpdate: "tool_call_update", toolCallId: "x", status: "failed" })
  for (const rest of [[back], [back, failed]])
    expect(read(prompt, asks, end, ...rest).items[1]).toMatchObject({ status: "stopped", ask: { answer: "cancelled" } })
})

test("a prompt says which Apps' words went with it, also of one from before the timeline", () => {
  const events = log(prompt, shown(), returned, end, { ...prompt, apps: ["Price preview"] })
  const earlier = { seq: 5, at: 5, running: false, apps: [["Price preview", "prices"]] satisfies [string, string][] }
  for (const part of [{ events }, { events: events.slice(4), earlier }])
    expect(partOf(part).items.at(-1)).toMatchObject({ files: [{ name: "Price preview", app: "prices" }] })
})

test("a call lets go of its long texts when it ends, and they are in the log of it", () => {
  const file = "a line\n".repeat(500)
  const tool = (seq: number, said: object): SessionEvent => ({
    seq,
    at: seq,
    ...update({ sessionUpdate: "tool_call_update", toolCallId: "t", ...said }),
  })
  const content = [{ type: "content", content: { type: "text", text: file } }]
  const started = [tool(1, { title: "Read a.ts", kind: "read", status: "in_progress", content })]
  const running = extend(emptyTimeline, started)
  expect(running.items[0]).toMatchObject({ content })

  const ended = [tool(2, { status: "completed", _meta: { terminal_output: { data: file } } })]
  const done = extend(running, ended)
  expect(JSON.stringify(done).length).toBeLessThan(1000)
  expect(done.items[0]).toMatchObject({ title: "Read a.ts", status: "completed", more: 2, output: file.slice(0, 200) })
  expect(wholeOf([...started, ...ended])).toMatchObject({ content, output: file })

  // Other texts are asked for under another number.
  expect(extend(done, [tool(3, { title: "Read it" })]).items[0]).toMatchObject({ title: "Read it", more: 3 })
})

test("a part of the log goes in front of the timeline as if both had been read at once", () => {
  const thought = update({ sessionUpdate: "agent_thought_chunk", content: { type: "text", text: "Hm" } })
  const plan = (status: "pending" | "completed") =>
    update({ sessionUpdate: "plan", entries: [{ content: "Look", priority: "medium", status }] })
  const run = (toolCallId: string) =>
    update({ sessionUpdate: "tool_call", toolCallId, title: "ls", status: "completed" })
  const events = log(
    prompt,
    plan("pending"),
    run("a"),
    thought,
    say("Found"),
    run("b"),
    plan("completed"),
    say("Done", "m2"),
    end,
  )
  const later = partOf({ events: events.slice(4), earlier: { seq: 5, at: 5000, running: true, promptAt: 1000 } })
  expect(later).toMatchObject({ seq: 9, running: false, items: [{ text: "Found" }, {}, {}, { text: "Done" }] })
  const whole = precede(later, { events: events.slice(0, 4) })
  expect(whole.earlier).toBeUndefined()
  const all = extend(emptyTimeline, events).items
  const isPlan = ({ kind }: { kind: string }) => kind === "plan"
  expect(whole.items.filter((item) => !isPlan(item))).toEqual(all.filter((item) => !isPlan(item)))
  // The plan says the same, and stays where the reader had it.
  expect(whole.items.filter(isPlan)).toMatchObject([{ seq: 7, entries: [{ status: "completed" }] }])
})

test("a timeline without its end goes on with what is in it, and knows what waits behind that", () => {
  const other = { ...ask, requestId: "r2", toolCall: { ...ask.toolCall, toolCallId: "t2" } }
  const events = log(prompt, ask, say("Hm"), other)
  const cut = cutAfter(extend(emptyTimeline, events.slice(0, 3)), 2)
  expect(kinds(cut)).toEqual(["prompt", "tool"])
  const waiting = extend(cut, events)
  expect(waiting).toMatchObject({ seq: 4, items: cut.items, cut: [{ ask: { requestId: "r2" } }] })
  const answers = ["r", "r2"].map((requestId): SessionEntry => ({
    type: "answer",
    requestId,
    answer: { kind: "option", optionId: "allow-once" },
  }))
  const over = extend(waiting, log(prompt, ask, say("Hm"), other, ...answers, end))
  expect(over).toMatchObject({ running: false, items: [{}, { ask: { answer: "allowed" } }] })
  expect(over.cut?.some(waits)).toBe(false)
  // What is said behind the gap does not go on with the words before it.
  const said = cutAfter(extend(emptyTimeline, log(prompt, say("Then"), ask)), 2)
  expect(extend(said, log(prompt, say("Then"), ask, say("Now"))).items).toEqual(said.items)
})

test("a timeline without its end says when a file is changed there, and not with every word", () => {
  const cut = cutAfter(extend(emptyTimeline, log(prompt, say("Then"), ask)), 2)
  const later = extend(cut, log(prompt, say("Then"), ask, say("Now")))
  expect(later.missing).toBe(cut.missing!)
  const content = [{ type: "diff" as const, path: "/a.md", oldText: null, newText: "a" }]
  const edit = update({ sessionUpdate: "tool_call", toolCallId: "e", title: "Write", status: "completed", content })
  expect(extend(later, log(prompt, say("Then"), ask, say("Now"), edit)).missing).toBe(5)
  // Or in what is shown, which may be left out next time.
  const running = update({ sessionUpdate: "tool_call", toolCallId: "e", title: "Write", status: "in_progress" })
  const shown = cutAfter(extend(emptyTimeline, log(prompt, running, say("Then"))), 2)
  const done = update({ sessionUpdate: "tool_call_update", toolCallId: "e", status: "completed", content })
  expect(extend(shown, log(prompt, running, say("Then"), done)).missing).toBe(4)
})

test("what was left out after a timeline comes back in parts, and is what it would have been", () => {
  const running = update({ sessionUpdate: "tool_call", toolCallId: "b", title: "Build", status: "in_progress" })
  const done = update({ sessionUpdate: "tool_call_update", toolCallId: "b", status: "completed" })
  const events = log(prompt, running, say("One"), done, end, prompt, say("Two"), say(" and three"), ask)
  const whole = extend(emptyTimeline, events)
  const cut = extend(cutAfter(extend(emptyTimeline, events.slice(0, 3)), 2), events)
  expect(cut).toMatchObject({ later: 3, seq: 9 })
  const more = follow(cut, { events: events.slice(2, 5), later: { seq: 6, at: 6, running: false } })
  expect(more).toMatchObject({ later: 6, seq: 9, items: whole.items.slice(0, 3) })
  expect(more.cut?.some(waits)).toBe(true)
  expect(follow(more, { events: events.slice(5) })).toEqual(whole)
})

test("what the agent thought last in a part ends where the next one begins", () => {
  const think = update({ sessionUpdate: "agent_thought_chunk", content: { type: "text", text: "Hm" } })
  const events = log(prompt, say("One"), think, say("Two"), think, say("Three"))
  const cut = cutAfter(extend(emptyTimeline, events), 1)
  const more = follow(cut, { events: events.slice(1, 3), later: { seq: 4, at: events[3]!.at, running: true } })
  expect(follow(more, { events: events.slice(3) })).toEqual(extend(emptyTimeline, events))
})

test("what a subagent does behind the end of a timeline changes nothing that is shown", () => {
  const child = (id: string, status: "completed" | "failed") =>
    update({
      sessionUpdate: "tool_call",
      toolCallId: id,
      title: id,
      status,
      _meta: { claudeCode: { parentToolUseId: "task" } },
    })
  const task = update({ sessionUpdate: "tool_call", toolCallId: "task", title: "Look", status: "in_progress" })
  const events = log(prompt, task, child("a", "failed"), child("b", "completed"), child("c", "failed"))
  const stopped = [...events, { ...log(end)[0]!, seq: 6, stopReason: "cancelled" } as SessionEvent]
  const cut = extend(cutAfter(extend(emptyTimeline, events.slice(0, 4)), 3), stopped)
  expect(cut.items[2]).toMatchObject({ id: "a", status: "failed" })
  // Nor what one thinks that works on in the background, after its call has ended.
  const thinks = update({
    sessionUpdate: "agent_thought_chunk",
    content: { type: "text", text: "Hm" },
    _meta: { claudeCode: { parentToolUseId: "bg" } },
  })
  const bg = update({ sessionUpdate: "tool_call", toolCallId: "bg", title: "Look", status: "completed" })
  const work = update({
    sessionUpdate: "tool_call",
    toolCallId: "x",
    title: "ls",
    status: "completed",
    _meta: { claudeCode: { parentToolUseId: "bg" } },
  })
  const all = log(prompt, bg, thinks, work, say("Meanwhile"), thinks, thinks)
  const before = cutAfter(extend(emptyTimeline, all.slice(0, 5)), 3)
  expect(extend(before, all).items).toEqual(before.items)
})

test("a timeline without its beginning says when something from there goes on", () => {
  const events = log(prompt, say("Later"), update({ sessionUpdate: "tool_call", toolCallId: "t", title: "ls" }))
  const part = partOf({ events, earlier: { seq: 1, at: 0, running: false } })
  const none = new Set<string>()
  const about = (toolCallId: string, parentToolUseId?: string): SessionEntry =>
    update({
      sessionUpdate: "tool_call_update",
      toolCallId,
      ...(parentToolUseId && { _meta: { claudeCode: { parentToolUseId } } }),
    })
  expect(goesBack(part, log(about("t"), say("More")), none)).toBeUndefined()
  expect(goesBack(part, log(about("long ago")), none)).toBe("long ago")
  expect(goesBack(part, log(about("long ago")), new Set(["long ago"]))).toBeUndefined()
  expect(goesBack(part, log(about("t", "long ago")), none)).toBe("long ago")
  // A call that the node asks about by itself, which nobody named before.
  const ask: SessionEntry = { type: "permission", requestId: "r", toolCall: { toolCallId: "new" }, options: [] }
  expect(
    goesBack(part, log(ask, { type: "answer", requestId: "r", answer: { kind: "decline" } }), none),
  ).toBeUndefined()
  // It begins with the log: there is nothing to go back to.
  expect(goesBack(extend(emptyTimeline, events), log(about("long ago")), none)).toBeUndefined()
})

test("a window has its picture in its card, also when the same one was sent twice, and another picture stands alone", () => {
  const image = (data: string) => ({ type: "image" as const, data, mimeType: "image/png" })
  const window = { type: "text" as const, text: writeSelection({ app: "Notes", text: "Milk", pictures: 1 }) }
  const content = [window, image("AAAA"), window, image("BBBB"), image("CCCC")]
  const [item] = extend(emptyTimeline, log({ type: "prompt", content })).items
  if (item?.kind !== "prompt") throw new Error("It is no prompt")
  expect(item.files.map(({ name, pictures }) => [name, pictures])).toEqual([
    ["Notes", [0]],
    ["Notes", [1]],
  ])
  expect(loosePictures(item).map(([place]) => place)).toEqual([2])
})
