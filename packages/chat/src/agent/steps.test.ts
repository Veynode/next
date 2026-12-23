import { expect, test } from "bun:test"
import { withoutLong } from "@veynode/protocol"
import { fileDiff } from "@veynode/ui"

import { editsIn, filesOf, nowOf, type Step, summaryOf } from "./steps"

const step = (toolKind: string, more: object = {}, nested: object[] = []) =>
  ({
    item: { kind: "tool", id: "", title: "Title", toolKind, status: "completed", content: [], locations: [], ...more },
    nested,
  }) as unknown as Step
const edit = (path: string, oldText: string | null, newText: string, more: object = {}) =>
  step("edit", { content: [{ type: "diff", path, oldText, newText }], ...more })

test("a file that was changed more than once is there once, with all that changed", () => {
  const files = filesOf([
    edit("/w/a", null, "one\ntwo\n"),
    edit("/w/b", "x", "y"),
    edit("/w/a", "two", "$& three"),
    edit("/w/b", "other", "part"),
    edit("/w/c", "c", "d", { status: "failed" }),
  ])
  expect(files).toEqual([
    { path: "/w/a", oldText: null, newText: "one\n$& three\n" },
    { path: "/w/b", oldText: "x\nother", newText: "y\npart" },
  ])
  expect(filesOf([edit("/w/b", "x", "y"), edit("/w/b", null, "new")])).toEqual([
    { path: "/w/b", oldText: "x", newText: "new" },
  ])
})

test("the line says what was done, how often, and what was not", () => {
  const steps = [
    edit("/w/a", "1", "2"),
    edit("/w/a", "2", "3"),
    step("execute"),
    step("execute", { status: "failed" }),
    step("read", { locations: [{ path: "/w/a" }] }),
    step("read", { locations: [{ path: "/w/a" }] }),
    step("search"),
    step("other", {}, [{}]),
    edit("/w/b", "1", "2", { status: "failed" }),
    step("execute", { ask: { answer: "declined" } }),
  ]
  expect(summaryOf(steps, "/w")).toEqual({
    did: "Edited 1 file, ran 2 commands, read 1 file, searched once, ran 1 subagent",
    failed: "2 failed, 1 declined",
  })
  expect(summaryOf([step("execute", { title: "cat /w/a" })], "/w")).toEqual({ did: "cat a", failed: undefined })
})

test("while it works, the line is what runs, or ran last", () => {
  const [done, busy] = [step("read", { title: "Read" }), step("execute", { title: "ls", status: "running" })]
  const thought = (endedAt?: number) => ({ item: { kind: "thought", endedAt }, nested: [] }) as unknown as Step
  expect(nowOf([busy, done], "").words).toBe("ls")
  expect(nowOf([done, thought(1)], "")).toEqual({ words: "Read", since: undefined })
  expect(nowOf([done, thought()], "").words).toBeUndefined()
})

test("a file whose texts are left out has the same counts as with them", () => {
  // Always the same numbers, as if at random.
  let seed = 7
  const random = (below: number) => (seed = (seed * 48_271) % 2_147_483_647) % below
  const lines = (count: number) => Array.from({ length: count }, () => `line ${random(30)} ${"of a file ".repeat(6)}`)
  for (let i = 0; i < 100; i++) {
    const before = lines(20 + random(20))
    const [oldText, newText] = [before, before.toSpliced(random(20), random(9), ...lines(random(9)))].map((all) =>
      all.join("\n"),
    ) as [string, string]
    const { additions, deletions } = fileDiff(oldText, newText)
    const { content } = withoutLong([{ type: "diff", path: "/w/a", oldText, newText }])
    expect(filesOf([step("edit", { content })])[0]?.leftOut).toMatchObject({ added: additions, removed: deletions })
    expect(editsIn({ content })[0]).toMatchObject({ oldText: "", newText: "" })
  }
})
