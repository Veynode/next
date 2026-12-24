import { describe, expect, test } from "bun:test"

import { changedSpan, diffLines, fileDiff, firstLines, splitLines } from "./line-diff"

const kinds = (a: string[], b: string[]) =>
  diffLines(a, b)
    .map((op) => op.kind[0])
    .join("")

describe("diffLines", () => {
  test("equal", () => expect(kinds(["a", "b"], ["a", "b"])).toBe("cc"))
  test("insert in the middle", () => expect(kinds(["a", "c"], ["a", "b", "c"])).toBe("cac"))
  test("delete", () => expect(kinds(["a", "b", "c"], ["a", "c"])).toBe("cdc"))
  test("replace is a delete then an add", () => expect(kinds(["a", "b", "c"], ["a", "x", "c"])).toBe("cdac"))
  test("from nothing and to nothing", () => {
    expect(kinds([], ["a", "b"])).toBe("aa")
    expect(kinds(["a", "b"], [])).toBe("dd")
    expect(kinds([], [])).toBe("")
  })
  test("a large file that is new, or changed in one place, takes no time", () => {
    const large = Array.from({ length: 50_000 }, (_, i) => `line ${i}`)
    expect(diffLines([], large)).toHaveLength(50_000)
    const ops = diffLines(large, large.toSpliced(25_000, 1, "other"))
    expect(ops.filter((o) => o.kind !== "context")).toEqual([
      { kind: "del", a: 25_000 },
      { kind: "add", b: 25_000 },
    ])
    expect(ops.at(-1)).toEqual({ kind: "context", a: 49_999, b: 49_999 })
  })
  test("a large file with nothing in common is all removed and then all added", () => {
    const lines = (of: string) => Array.from({ length: 20_000 }, (_, i) => `${of} ${i}`)
    expect(kinds(["same", ...lines("old")], ["same", ...lines("new")])).toBe(
      `c${"d".repeat(20_000)}${"a".repeat(20_000)}`,
    )
  })
  test("a large file with half of its lines changed keeps the others", () => {
    const lines = Array.from({ length: 12_000 }, (_, i) => `line ${i}`)
    const changed = lines.map((line, i) => (i % 2 ? `other ${i}` : line))
    expect(kinds(lines, changed)).toBe("cda".repeat(6000))
  })
  test("the script rebuilds both sides", () => {
    const a = "the quick brown fox jumps over the lazy dog".split(" ")
    const b = "a quick red fox leaps over the dog today".split(" ")
    const ops = diffLines(a, b)
    expect(ops.filter((o) => o.kind !== "add").map((o) => a[o.a ?? -1])).toEqual(a)
    expect(ops.filter((o) => o.kind !== "del").map((o) => b[o.b ?? -1])).toEqual(b)
  })
})

describe("changedSpan", () => {
  test("marks only the middle", () =>
    expect(changedSpan("total = 100", "total = 128")).toEqual({ before: [9, 11], after: [9, 11] }))
  test("nothing in common", () => expect(changedSpan("abc", "xyz")).toBeUndefined())
})

describe("fileDiff", () => {
  const before = Array.from({ length: 20 }, (_, i) => `line ${i + 1}`).join("\n")
  const after = before.replace("line 10", "line ten").replace("line 18", "line 18\nline 18.5")

  test("counts and kind", () => {
    const d = fileDiff(before, after)
    expect([d.additions, d.deletions, d.kind]).toEqual([2, 1, "changed"])
  })
  test("folds what is far from a change, and only stretches worth folding", () => {
    // Changes at 10 and after 18: 7–13 and 16–20 are kept, 14–15 is too short to fold.
    const close = fileDiff(before, after, 3)
    expect(close.hunks.length).toBe(1)
    expect(close.hunks[0]?.hiddenBefore).toBe(6)
    expect(close.hiddenAfter).toBe(0)
    // Changes at 2 and 19: 6–15 is folded.
    const far = fileDiff(before, before.replace("line 2\n", "line two\n").replace("line 19", "line nineteen"), 3)
    expect(far.hunks.map((h) => h.hiddenBefore)).toEqual([0, 10])
  })
  test("numbers both sides", () => {
    const line = fileDiff(before, after).hunks[0]?.lines.find((l) => l.kind === "add")
    expect(line).toMatchObject({ newNo: 10, text: "line ten", mark: [5, 8] })
  })
  test("a new file is all additions", () => {
    const d = fileDiff(null, "a\nb\n")
    expect([d.kind, d.additions, d.deletions, d.hunks.length]).toEqual(["new", 2, 0, 1])
  })
  test("trailing newline is not a line", () => expect(splitLines("a\nb\n")).toEqual(["a", "b"]))
  test("a long one ends after 12 of the lines that show, and one that would hide less than 4 is whole", () => {
    const lines = (count: number) => Array.from({ length: count }, (_, i) => `line ${i}`)
    expect(firstLines(fileDiff(null, lines(15).join("\n")))).toBeUndefined()
    expect(firstLines(fileDiff(null, lines(16).join("\n")))).toBe(12)
    // Changes at 10 and 90, of 8 lines each with what is around them, and at 50: the 12th is the 4th of the second one.
    const changed = lines(100).map((line, i) => (i === 10 || i === 50 || i === 90 ? "other" : line))
    const far = fileDiff(lines(100).join("\n"), changed.join("\n"))
    expect(firstLines(far)).toBe(far.hunks[1]!.start + 4)
    // One line that fills many screens is long as well.
    expect(firstLines(fileDiff(null, "x".repeat(20_000)))).toBe(1)
  })
})
