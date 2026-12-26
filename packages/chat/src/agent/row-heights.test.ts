import { expect, test } from "bun:test"

import { agentRowHeight } from "./row-heights"
import type { TimelineItem } from "./timeline"

// What the samples say is read in a browser, where the list tells in the console when a row is not as high as it was
// said to be. Here: which of them a row goes by.
const by: Parameters<typeof agentRowHeight>[2] = {
  prompt: (item, time) => item.text.length + (time ? 1000 : 0),
  answer: (text) => (text === "<b>" ? undefined : text.length),
  thought: 20,
  info: (title, detail = "") => title.length + detail.length,
  summary: 36,
  failed: () => 1,
  shown: 52,
  videoName: 36,
  branched: 24,
  plan: (entries) => entries.length,
  line: 21,
  opens: 22,
  files: (count) => count * 100,
  agreed: (text) => 200 + text.length,
  permission: (names, command, note) => 1000 * names.length + (command?.length ?? 0) + (note?.length ?? 0),
  question: (item) => 300 + item.message.length,
  answered: () => 400,
  takeover: () => 450,
  workflow: (phases) => 600 + phases,
  app: 500,
  appFrame: 40,
  turnEnd: 32,
}
const heightOf = (item: object, more: object = {}) =>
  agentRowHeight(
    {
      id: "",
      item: item as TimelineItem,
      steps: undefined,
      nested: [],
      time: undefined,
      live: false,
      running: false,
      above: 0,
      joins: undefined,
      news: false,
      ...more,
    },
    400,
    by,
    true,
  )
const tool = (more: object = {}) => ({
  kind: "tool",
  title: "",
  toolKind: "read",
  status: "completed",
  content: [],
  ...more,
})
const text = { type: "content", content: { type: "text", text: "words" } }
const diff = { type: "diff", path: "a", oldText: "a", newText: "b" }

test("words", () => {
  expect(heightOf({ kind: "prompt", text: "ab" }, { time: "12:00" })).toBe(1002)
  expect(heightOf({ kind: "text", text: "abc" })).toBe(3)
  expect(heightOf({ kind: "text", text: "<b>" })).toBeUndefined()
  expect(heightOf({ kind: "notice", tone: "info", title: "ab", detail: "c" })).toBe(3)
  expect(heightOf({ kind: "notice", tone: "error", title: "ab" })).toBe(1)
  expect(heightOf({ kind: "plan", entries: [1, 2] })).toBe(2)
})

test("a video is as large as there is room for, with its name under it", () => {
  const heightWith = (width: number, height: number) => heightOf({ kind: "shown", video: { width, height } })
  // 400 of room. One that lies is no higher than 320, one that stands no higher than 480.
  expect(heightWith(1600, 800)).toBe(200 + 36)
  expect(heightWith(500, 500)).toBe(320 + 36)
  expect(heightWith(720, 1280)).toBe(480 + 36)
  expect(heightOf({ kind: "shown" })).toBe(52)
})

test("the space above a row is part of it, also of one that is drawn to know", () => {
  expect(heightOf({ kind: "text", text: "abc" }, { above: 12 })).toBe(15)
  expect(heightOf({ kind: "text", text: "<b>" }, { above: 12 })).toBeUndefined()
})

test("the row at the end of an answer is part of it, also under words whose height is known already", () => {
  const item = { kind: "text", text: "abc" }
  expect([heightOf(item), heightOf(item, { ends: [item] }), heightOf(item)]).toEqual([3, 35, 3])
  expect(heightOf({ kind: "notice", tone: "info", title: "ab" }, { ends: [item] })).toBe(34)
})

test("what still grows is drawn", () => {
  expect(heightOf({ kind: "text", text: "abc" }, { live: true })).toBeUndefined()
  expect(heightOf({ kind: "thought" }, { running: true })).toBeUndefined()
  expect(heightOf({ kind: "thought", endedAt: 1 }, { running: true })).toBe(20)
})

test("a tool is a line, or one for each file", () => {
  expect(heightOf(tool())).toBe(21)
  expect(heightOf(tool({ content: [text] }))).toBe(22)
  expect(heightOf(tool({ toolKind: "execute" }))).toBe(22)
  expect(heightOf(tool(), { nested: [{ kind: "text", text: "a" }] })).toBe(22)
  expect(heightOf(tool({ content: [diff, text, diff] }))).toBe(200)
  expect(heightOf(tool({ content: [diff], status: "failed" }))).toBe(21)
  expect(heightOf(tool({ toolKind: "switch_mode", content: [text] }))).toBe(205)
})

test("steps that are one line are as high as one", () => {
  expect(heightOf(tool({ content: [diff, diff] }), { steps: [] })).toBe(22)
})

test("a workflow is as high as it has phases, or one row without them", () => {
  const phases = [
    { id: 1, title: "Read" },
    { id: 2, title: "Check" },
  ]
  expect(heightOf(tool({ content: [text], workflow: { phases, agents: [{ id: 1, phase: 2 }] } }))).toBe(602)
  expect(heightOf(tool({ workflow: { phases: [], agents: [] } }))).toBe(601)
})

test("an App has its card, whatever else the step has", () => {
  const app = { id: "a", title: "", server: "", input: {} }
  expect(heightOf(tool({ app, content: [text] }))).toBe(500)
  expect(heightOf(tool({ app }), { nested: [tool({ ask: { options: [] } })] })).toBe(500)
  expect(heightOf(tool({ app }), { appHeight: 300 })).toBe(340)
})

const ask = { options: [{ name: "Yes" }, { name: "No" }] }

test("a question", () => {
  expect(heightOf({ kind: "question", message: "ab" })).toBe(302)
  expect(heightOf({ kind: "question", message: "ab", answer: null })).toBe(400)
})

test("a secret that is asked for is drawn, and one that was given is as high as an answer", () => {
  const secret = { what: "Key", reason: "", place: { kind: "file", path: ".env", name: "KEY" } }
  expect(heightOf({ kind: "secret", secret })).toBeUndefined()
  expect(heightOf({ kind: "secret", secret, answer: "done" })).toBe(400)
})

test("a step that asks has its card under it", () => {
  expect(heightOf(tool({ ask }))).toBe(2021)
  expect(heightOf(tool({ ask: { ...ask, answer: "allowed" } }))).toBe(21)
  expect(heightOf(tool({ ask, status: "stopped" }))).toBe(21)
  expect(heightOf(tool({ toolKind: "execute", command: "ls", content: [text], ask }))).toBe(2029)
  expect(heightOf(tool({ toolKind: "switch_mode", content: [text], ask }))).toBe(2205)
})

test("what is open above a question is drawn", () => {
  expect(heightOf(tool({ content: [text], ask }))).toBeUndefined()
  expect(heightOf(tool({ content: [diff], ask }))).toBeUndefined()
  expect(heightOf(tool(), { nested: [tool({ ask })] })).toBeUndefined()
})
