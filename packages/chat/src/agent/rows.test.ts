import { expect, test } from "bun:test"

import { rowsOf } from "./rows"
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
  // What is under a single step, or under words, is not in their row.
  expect(stillOf([tool("a")])).toBeUndefined()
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
    [12, undefined],
    [20, undefined],
  ])
  const file = read([prompt("1"), prompt("2", 0, { files: [{ name: "a" }] })])
  expect(file.map(({ above, joins }) => [above, joins])).toEqual([
    [0, undefined],
    [12, undefined],
  ])
})
