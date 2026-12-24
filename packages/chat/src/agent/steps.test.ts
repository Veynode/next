import { expect, test } from "bun:test"
import { withoutLong } from "@veynode/protocol"
import { fileDiff } from "@veynode/ui"

import { aroundFolder, editIn, editsIn, filesOf, linesOf, nowOf, type Step, summaryOf } from "./steps"
import type { ToolItem } from "./timeline"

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

test("each changed file is one line, where it was changed first, and each other step is one", () => {
  const steps = [step("execute"), edit("/w/a", "1", "2"), step("read"), edit("/w/b", "x", "y"), edit("/w/a", "2", "3")]
  const lines = linesOf(steps)
  expect(lines.map(({ path }) => path)).toEqual([undefined, "/w/a", undefined, "/w/b"])
  expect(lines[1]).toMatchObject({ calls: [steps[1]!.item, steps[4]!.item] })
  expect(editIn("/w/a")([steps[1]!.item, steps[4]!.item] as ToolItem[])).toMatchObject({ oldText: "1", newText: "3" })
})

const read = (path: string) => step("read", { locations: [{ path }] })

test("the line says what was done, how often, and what was not: files that were written first, the rest as it came", () => {
  const steps = [
    read("/w/src/a.ts"),
    read("/w/src/a.ts"),
    read("/w/src/b.ts"),
    step("execute"),
    edit("/w/src/b.ts", "1", "2"),
    step("execute", { status: "failed" }),
    edit("/w/src/b.ts", "2", "3"),
    step("search"),
    edit("/w/c", "1", "2", { status: "failed" }),
    step("execute", { ask: { answer: "declined" } }),
  ]
  expect(summaryOf(steps, "/w")).toEqual({
    did: "Edited b.ts, read a.ts, ran 2 commands, ran a search",
    failed: "2 failed, 1 declined",
  })
})

test("an edit that was stopped before it was allowed is not said to be done", () => {
  const steps = [edit("/w/a", "1", "2", { status: "stopped" }), step("edit", { status: "stopped" }), step("execute")]
  expect(filesOf(steps)).toEqual([])
  expect(summaryOf(steps, "/w").did).toBe("Ran a command")
})

test("from five kinds on, the line writes out three and counts what was done of the others", () => {
  const steps = [step("fetch"), read("/w/a"), read("/w/b"), step("execute"), step("search"), step("other", {}, [{}])]
  expect(summaryOf(steps, "/w").did).toBe("Opened a page, read 2 files, ran a command, and 2 more actions")
})

test("one call says itself what it was, and one about a file only its name, not too long", () => {
  const did = (one: Step) => summaryOf([one], "/w").did
  expect(did(step("execute", { title: "cat /w/a" }))).toBe("cat a")
  expect(did(edit("/w/a", "1", "2", { title: "Edit a", status: "failed" }))).toBe("Edit a")
  expect(did(read("/w/src/a-file-with-a-name-that-is-long.test.ts"))).toBe("Read a-file-wi…ng.test.ts")
})

test("the folder of the file that a line is about can be cut, and nothing else of the line", () => {
  expect(aroundFolder("Read src/a/b.ts (1 - 50)", "src/a/b.ts")).toEqual(["Read ", "src/a/", "b.ts (1 - 50)"])
  expect(aroundFolder("Read src\\a\\b.ts", "src\\a\\b.ts")).toEqual(["Read ", "src\\a\\", "b.ts"])
  expect(aroundFolder("Read b.ts", "b.ts")).toBeUndefined()
  expect(aroundFolder("Look around", "src/a/b.ts")).toBeUndefined()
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
