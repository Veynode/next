import type { DiffLine } from "@veynode/ui"
import { expect, test } from "bun:test"

import { written } from "./selection"

const same = (no: number, text: string): DiffLine => ({ kind: "context", oldNo: no, newNo: no + 1, text })
const lines: DiffLine[] = [
  { kind: "add", newNo: 1, text: "new" },
  same(1, "one"),
  { kind: "del", oldNo: 2, text: "two" },
  { kind: "add", newNo: 3, text: "2" },
  ...Array.from({ length: 6 }, (_, i) => same(3 + i, `${3 + i}`)),
]

test("a change is written as a patch, with the numbers the file has now", () => {
  expect(written(lines, [1, 2, 3], true)).toEqual({ text: " one\n-two\n+2", lines: [2, 3], diff: true })
  // What is gone is on no line of it.
  expect(written(lines, [2], true)).toEqual({ text: "-two", diff: true })
  // In an edit of the conversation nobody knows where in the file it is.
  expect(written(lines, [0], false)).toEqual({ text: "+new", diff: true })
})

test("lines that did not change are those of the file, unless some between them are not shown", () => {
  expect(written(lines, [4, 5], true)).toEqual({ text: "3\n4", lines: [4, 5] })
  expect(written(lines, [4, 9], true)).toEqual({
    text: " 3\n@@ 4 unchanged lines @@\n 8",
    lines: [4, 9],
    diff: true,
  })
})
