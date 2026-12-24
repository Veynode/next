import { expect, test } from "bun:test"
import { emptyTimeline, extend, wholeOf } from "@veynode/chat/log"
import type { SessionEvent } from "@veynode/protocol"

import { editingCalls, editsOf, filesChanged, lastChanged, outputsOf, outputText } from "./chat-edits"

const edit = (seq: number, path: string, oldText: string | null, newText: string, failed = false): SessionEvent => ({
  seq,
  at: seq,
  type: "update",
  update: {
    sessionUpdate: "tool_call",
    toolCallId: `t${seq}`,
    title: "Edit",
    kind: "edit",
    status: failed ? "failed" : "completed",
    content: [{ type: "diff", path, oldText, newText }],
  },
})

test("the files a chat changed have their counts, also without the texts, and one that ended as it was is not listed", () => {
  const lines = (n: number, from = 0) =>
    Array.from({ length: n }, (_, i) => `const line${from + i} = "text"\n`).join("")
  const events = [
    edit(1, "/work/a.ts", null, "1"),
    edit(2, "/work/b.ts", "x", "y"),
    edit(3, "/work/a.ts", "1", "2"),
    edit(4, "/work/a.ts", "other part", "changed"),
    edit(5, "/elsewhere/c.ts", "c", "d", true),
    edit(6, "/elsewhere/c.ts", "c", "d"),
    edit(7, "/work/b.ts", "y", "x"),
    edit(8, "/work/long.ts", null, lines(100)),
    edit(9, "/work/long.ts", lines(100), lines(103)),
    edit(10, "/work/made.ts", null, "text"),
    edit(11, "/work/made.ts", "text", ""),
    edit(12, "/work/empty.ts", null, ""),
  ]
  const calls = editingCalls(extend(emptyTimeline, events))
  const files = filesChanged(calls, "/work")
  const byLast = ["long.ts", "b.ts", "/elsewhere/c.ts", "a.ts"]
  expect(lastChanged(calls, "/work")).toEqual(byLast)
  expect(files).toMatchObject([
    { path: "a.ts", isNew: true, added: 2, deleted: 1 },
    { path: "/elsewhere/c.ts", isNew: false, added: 1, deleted: 1 },
    { path: "long.ts", isNew: true, added: 103, deleted: 0 },
    { path: "empty.ts", added: 0, deleted: 0 },
  ])
  expect(editsOf(calls, "/work", "a.ts")).toEqual([
    { oldText: null, newText: "2" },
    { oldText: "other part", newText: "changed" },
  ])
  // Read, the two long ones are one.
  const whole = calls.map((call) =>
    call.more ? { ...call, ...wholeOf(events.filter(({ seq }) => call.id === `t${seq}`)) } : call,
  )
  expect(editsOf(whole, "/work", "long.ts")).toEqual([{ oldText: null, newText: lines(103) }])

  const later = filesChanged(
    editingCalls(extend(emptyTimeline, [...events, edit(13, "/work/long.ts", lines(3), lines(3, 50))])),
    "/work",
  )
  expect(later.map(({ version }, i) => version === files[i]?.version)).toEqual([true, true, false, true])
})

test("the files the agent wrote come with its later edits, the last one first and without those it deleted", () => {
  const long = "long ".repeat(1000)
  const timeline = extend(emptyTimeline, [
    edit(1, "/work/a.md", null, "one two"),
    edit(2, "/work/b.ts", "x", "y"),
    edit(3, "/work/gone.md", null, "text"),
    edit(4, "/work/c.md", null, "c"),
    edit(5, "/work/a.md", "two", "$& three"),
    edit(6, "/work/gone.md", "text", ""),
    edit(7, "/work/long.md", null, long),
    edit(8, "/work/long gone.md", null, long),
    edit(9, "/work/long gone.md", long, ""),
    // Something else wrote more in it than the agent did.
    edit(10, "/work/grown.md", null, "short"),
    edit(11, "/work/grown.md", long, "less"),
  ])
  const calls = editingCalls(timeline)
  expect(outputsOf(calls, "/work")).toEqual(["grown.md", "long.md", "c.md", "a.md"])
  expect(outputText(calls, "/work", "a.md")).toBe("one $& three")
})

test("an edit of what another one wrote counts as one with it, as in the chat", () => {
  const counts = (...edits: [oldText: string | null, newText: string][]) =>
    filesChanged(
      editingCalls(
        extend(
          emptyTimeline,
          edits.map(([oldText, newText], i) => edit(i + 1, "/work/a.ts", oldText, newText)),
        ),
      ),
      "/work",
    ).map(({ added, deleted }) => [added, deleted])
  expect(counts([null, "a\nb\nc\n"], ["b\n", "x\n"])).toEqual([[3, 0]])
  expect(counts(["a\n", "a\nb\n"], ["other\n", "part\n"], ["b\n", "c\n"])).toEqual([[2, 1]])
  // Taken back in the middle of a longer one.
  expect(counts(["a\nb\n", "a\nb\nc\n"], ["b\nc\n", "b\n"])).toEqual([])
})
