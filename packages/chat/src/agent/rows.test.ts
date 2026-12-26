import { expect, test } from "bun:test"

import { fileId, isStill, isUnanswered, openedIn, roomHeldFor, rowsOf } from "./rows"
import type { Timeline, TimelineItem } from "./timeline"

const HOUR = 60 * 60 * 1000
const item = (id: string, more: object = {}) => ({ id, seq: 0, kind: "text", text: id, ...more }) as TimelineItem
const prompt = (id: string, at = 0, more: object = {}) =>
  item(id, { kind: "prompt", at, images: [], files: [], ...more })
const tool = (id: string, more: object = {}) => item(id, { kind: "tool", status: "completed", content: [], ...more })
const read = (items: TimelineItem[], running = false) => rowsOf({ seq: 1, running, items } as Timeline)

test("what subagents do is one list under the first call, however deep", () => {
  const items = [tool("a"), tool("b", { parent: "a" }), item("c", { parent: "b" }), item("d")]
  const rows = read(items)
  expect(rows.map(({ id }) => id)).toEqual(["a", "d"])
  expect(rows[0]!.nested).toEqual([items[1]!, items[2]!])
  expect(read([item("orphan", { parent: "gone" })])).toHaveLength(1)
})

test("that list is the same one until something in it changes", () => {
  const items = [tool("a"), item("b", { parent: "a" })]
  const before = read(items)[0]!.nested
  expect(read([...items, item("c")])[0]!.nested).toBe(before)
  expect(read([items[0]!, item("b", { parent: "a" })])[0]!.nested).not.toBe(before)
})

test("a question is in the place of the call that asks it", () => {
  const rows = read([tool("t"), item("q", { kind: "question", toolCallId: "t" })])
  expect(rows.map(({ id }) => id)).toEqual(["q"])
})

test("a card about Veynode itself stays by itself between the steps, also once it is answered", () => {
  const card = tool("c", { card: { about: "task", line: "" }, ask: { requestId: "r", options: [], answer: "allowed" } })
  expect(read([tool("a"), tool("b"), card, tool("d"), tool("e")]).map(({ id }) => id)).toEqual(["a", "c", "d"])
})

test("an answer is waited for until something came of the prompt, and not of one that was read on the way", () => {
  const waits = (...items: TimelineItem[]) => isUnanswered({ seq: 1, running: true, items } as Timeline)
  const waited = prompt("2", 0, { waited: true })
  expect(waits(prompt("1"))).toBe(true)
  expect(waits(prompt("1"), item("a"))).toBe(false)
  expect(waits(prompt("1"), tool("t"), waited)).toBe(false)
  expect(waits(prompt("1"), item("a", { turnEndedAt: 1 }), waited)).toBe(true)
  expect(waits(prompt("1"), item("n", { kind: "notice", past: true }))).toBe(true)
  expect(isUnanswered({ seq: 1, running: false, items: [prompt("1")] } as Timeline)).toBe(false)
})

test("what runs says itself that the agent works, also a summary of its context", () => {
  const still = (last: TimelineItem) => {
    const timeline = { seq: 1, running: true, items: [prompt("1"), last] } as Timeline
    return isStill(timeline, rowsOf(timeline).at(-1))
  }
  const summary = (state: string) => item("n", { kind: "notice", tone: "info", summary: state })
  expect([still(tool("t", { status: "running" })), still(summary("running"))]).toEqual([false, false])
  expect([still(tool("t")), still(summary("done"))]).toEqual([true, true])
})

test("a line of steps is found by the id it was opened with, whatever the row has become", () => {
  const found = (items: TimelineItem[], id: string) => {
    const line = openedIn(read(items), id)
    return line && [line.isFolded, line.steps.map(({ item }) => item.id).join(" "), line.file]
  }
  const diff = (path: string) => ({ type: "diff", path, oldText: null, newText: "a" })
  const two = tool("b", { content: [diff("/x"), diff("/y")] })
  expect(found([prompt("1"), two], "b")).toEqual([false, "b", undefined])
  expect(found([prompt("1"), two], fileId("b", 1))).toEqual([false, "b", 1])
  // Another one came after it, and more of the log before it.
  expect(found([two, tool("c")], fileId("b", 1))).toEqual([true, "b c", undefined])
  expect(found([tool("a"), two, tool("c")], "b")).toEqual([true, "a b c", undefined])
  // A subagent's is by itself, also when what started it is one of several.
  const nested = [tool("a"), two, tool("c", { parent: "a" }), item("d", { parent: "a" })]
  expect(found(nested, "c")).toEqual([false, "c", undefined])
  // One that fails tells of no files any more, and says why under the same line.
  expect(found([tool("b", { status: "failed" })], fileId("b", 1))).toEqual([false, "b", undefined])
  // Words are no steps, and one id may be the beginning of another.
  expect([found(nested, "d"), found([tool("t1")], "t"), found([tool("t")], "t 1")]).toEqual([
    undefined,
    undefined,
    undefined,
  ])
})

test("a turn that begins or ends changes only its own rows", () => {
  const items = [prompt("1"), item("a"), prompt("2"), item("b")]
  expect(read(items, true).map(({ running, live }) => [running, live])).toEqual([
    [false, false],
    [false, false],
    [true, false],
    [true, true],
  ])
  expect(read(items).some(({ running, live }) => running || live)).toBe(false)
})

test("what is said or asked is news, the steps of the work are not", () => {
  const items = [prompt("1"), item("a"), tool("b"), tool("c", { ask: { requestId: "r", options: [] } })]
  expect(read([...items, item("d", { parent: "b" })]).map(({ news }) => news)).toEqual([false, true, false, true])
})

test("the steps between two messages are one row, what waits for the person is not in it", () => {
  const ask = { requestId: "r", options: [] }
  const thought = item("t", { kind: "thought" })
  const items = [prompt("1"), thought, tool("a"), tool("b", { ask }), tool("c"), item("d"), tool("e"), item("f")]
  const shown = (all: TimelineItem[]) =>
    read(all).map(({ id, steps }) => (steps ? steps.map((step) => step.item.id) : id))
  expect(shown(items)).toEqual(["1", ["t", "a"], "b", "c", "d", "e", "f"])
  const answered = items.map((one) => (one.id === "b" ? tool("b", { ask: { ...ask, answer: "allowed" } }) : one))
  expect(shown(answered)).toEqual(["1", ["t", "a", "b", "c"], "d", "e", "f"])
  // An App and a plan to agree to are for themselves, and thoughts alone are no work.
  const plan = tool("p", {
    toolKind: "switch_mode",
    content: [{ type: "content", content: { type: "text", text: "x" } }],
  })
  expect(shown([tool("a"), tool("b", { app: {} }), plan, thought, item("u", { kind: "thought" })])).toEqual([
    "a",
    "b",
    "p",
    "t",
    "u",
  ])
})

test("a line of steps goes on between two of them, but not while the person is asked", () => {
  const stillOf = (items: TimelineItem[], running = true) =>
    rowsOf({ seq: 1, at: 7, running, items } as Timeline).at(-1)!.still
  const steps = [tool("a"), tool("b")]
  expect(stillOf(steps)).toBe(7)
  expect(stillOf(steps, false)).toBeUndefined()
  expect(stillOf([...steps, tool("c", { status: "running" })])).toBeUndefined()
  expect(stillOf([tool("q", { ask: { requestId: "r", options: [] } }), ...steps])).toBeUndefined()
  // Also after one that is alone, or a thought, but not under words.
  expect(stillOf([item("h", { kind: "thought", endedAt: 1 })])).toBe(7)
  expect(stillOf([tool("a")])).toBe(7)
  expect(stillOf([tool("a"), item("w")])).toBeUndefined()
})

test("a row of steps is the same until one of them changes", () => {
  const items = [tool("a"), tool("b")]
  const before = read(items)[0]!.steps
  expect(read([...items, item("c")])[0]!.steps).toBe(before)
  expect(read([items[0]!, tool("b")])[0]!.steps).not.toBe(before)
})

test("pictures that the agent shows one after the other are one row, and the same one until there are more", () => {
  const picture = (id: string) => item(id, { kind: "image", image: { data: "", mimeType: "image/png" } })
  const items = [prompt("p"), picture("a"), picture("b"), item("t"), picture("c")]
  const [, both, , one] = read(items)
  expect([both?.id, both?.pictures?.map(({ id }) => id), one?.id, one?.pictures]).toEqual([
    "a",
    ["a", "b"],
    "c",
    undefined,
  ])
  expect(both?.news).toBe(2)
  expect(read([...items, item("u")])[1]?.pictures).toBe(both!.pictures!)
  expect(read([...items, picture("d")])[3]?.pictures?.map(({ id }) => id)).toEqual(["c", "d"])
})

test("a prompt after a pause has its time", () => {
  const rows = read([prompt("1", 0), prompt("2", HOUR), prompt("3", 2 * HOUR + 1)])
  expect(rows.map(({ time }) => time !== undefined)).toEqual([true, false, true])
})

test("bubbles that follow each other meet, paragraphs keep apart", () => {
  const rows = read([prompt("1"), prompt("2"), prompt("3"), item("a"), item("b")])
  expect(rows.map(({ above, joins }) => [above, joins])).toEqual([
    [0, "below"],
    [4, "above below"],
    [4, "above"],
    [20, undefined],
    [20, undefined],
  ])
  const file = read([prompt("1"), prompt("2", 0, { files: [{ name: "a" }] })])
  expect(file.map(({ above, joins }) => [above, joins])).toEqual([
    [0, undefined],
    [16, undefined],
  ])
})

test("the air above a row goes by the one before it, once steps are one line", () => {
  const airOf = (items: TimelineItem[], more: object = {}) =>
    rowsOf({ seq: 1, running: false, items, ...more } as Timeline).map(({ above }) => above)
  const work = [item("t", { kind: "thought" }), tool("a"), tool("b")]
  expect(airOf([prompt("1"), ...work, item("c"), tool("d"), item("e")])).toEqual([0, 20, 16, 16, 16])
  // The next turn stands apart, by as much with the row at the end of an answer as without it.
  expect(airOf([prompt("1"), item("a"), prompt("2"), tool("b"), prompt("3")])).toEqual([0, 20, 16, 20, 40])
  // The time above a prompt has some of that in it.
  expect(airOf([prompt("1"), item("a"), prompt("2", 2 * HOUR), tool("b"), prompt("3", 4 * HOUR)])).toEqual([
    0, 20, 8, 20, 32,
  ])
  // What is before the first one is not here.
  expect(airOf([item("a")], { earlier: { seq: 5, at: 0, running: true } })).toEqual([16])
})

test("a turn that is over ends with what was said last in it", () => {
  const endsOf = (items: TimelineItem[], more: object = {}) =>
    rowsOf({ seq: 1, running: false, items, ...more } as Timeline).flatMap(({ id, ends, endedAt, latest }) =>
      ends ? [[id, ends.map((one) => one.id).join(" "), endedAt, latest === true]] : [],
    )
  const over = { turnEndedAt: 7 }
  const first = [prompt("1"), item("a"), tool("b"), item("c"), item("d", over)]
  const next = prompt("2", 0, { waited: true })
  expect(endsOf(first)).toEqual([["d", "c d", 7, true]])
  expect(endsOf([...first, next, item("e")], { running: true })).toEqual([["d", "c d", 7, true]])
  expect(endsOf([...first, next, item("e", over)])).toEqual([
    ["d", "c d", 7, false],
    ["e", "e", 7, true],
  ])
  // What was said of the turn is under its words, and what came after it is not of it.
  const stopped = item("s", { kind: "notice", tone: "info", ...over })
  expect(endsOf([prompt("1"), item("a"), stopped, item("n", { kind: "notice", tone: "info" })])).toEqual([
    ["s", "a", 7, true],
  ])
  // Without words after its last step there is nothing to copy.
  expect(endsOf([prompt("1"), item("a"), tool("b"), stopped])).toEqual([])
  expect(endsOf([prompt("1"), item("a"), tool("t"), item("q", { kind: "question", toolCallId: "t" })])).toEqual([])
})

test("where the log does not say that a turn ended, nobody knows when, and it may still go on", () => {
  const endsOf = (items: TimelineItem[], more: object = {}) =>
    rowsOf({ seq: 1, running: false, items, ...more } as Timeline).map(({ ends, endedAt }) => [
      ends !== undefined,
      endedAt,
    ])
  const over = [true, undefined]
  const not = [false, undefined]
  expect(endsOf([prompt("1"), item("a"), prompt("2"), item("b")])).toEqual([not, over, not, over])
  // The agent read this one while it worked.
  expect(endsOf([prompt("1"), item("a"), prompt("2", 0, { waited: true }), item("b")])).toEqual([not, not, not, over])
  expect(endsOf([prompt("1"), item("a")], { running: true })).toEqual([not, not])
  expect(endsOf([prompt("1"), item("a")], { cut: [item("b")] })).toEqual([not, not])
})

test("the end of a turn is the same until its words change", () => {
  const items = [prompt("1"), item("a"), item("b", { turnEndedAt: 7 })]
  const before = read(items)[2]!.ends
  expect(read([...items, prompt("2")], true)[2]!.ends).toBe(before)
  expect(read([items[0]!, item("a"), items[2]!])[2]!.ends).not.toBe(before)
})

test("the talk keeps its height anew for each card that goes in a turn", () => {
  const held = (items: TimelineItem[], more: object = {}) =>
    roomHeldFor({ seq: 1, running: true, items, ...more } as Timeline)
  const asks = tool("a", { status: "running", ask: { requestId: "r", options: [] } })
  const answered = tool("a", { ask: { requestId: "r", options: [], answer: "allowed" } })
  const question = item("q", { kind: "question", answer: null })
  expect(held([prompt("1"), tool("t"), asks])).toEqual({ turn: "1", by: undefined })
  const first = held([prompt("1"), answered])
  expect(first).toEqual({ turn: "1", by: expect.any(String) })
  // The work was stopped, and nobody waits for the answer.
  expect(held([prompt("1"), { ...asks, status: "stopped" } as TimelineItem])).toEqual(first)
  expect(held([prompt("1"), answered, item("b")])).toEqual(first)
  expect(held([prompt("1"), answered, prompt("2", 0, { waited: true })])).toEqual(first)
  expect(held([prompt("1"), answered, question]).by).not.toBe(first.by)
  expect(held([prompt("1"), answered, item("n", { kind: "notice", past: true })]).by).not.toBe(first.by)
  expect(held([prompt("1"), answered, prompt("2")])).toEqual({ turn: "2", by: undefined })
  expect(held([prompt("1"), answered], { cut: [item("b")] })).toEqual({})
})
