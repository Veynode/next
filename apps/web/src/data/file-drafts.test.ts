import type { FileContent } from "@veynode/protocol"
import { expect, test } from "bun:test"

import { afterSave, beside, drafted } from "./file-drafts"

const draft = { version: "1", was: "a\n", text: "b\n" }
const file = (version: string, text: string): FileContent => ({ kind: "text", version, text, cut: false })

test("what is written is a draft until it is the same again", () => {
  expect(drafted({ version: "1", was: "a" }, "b")).toEqual({ version: "1", was: "a", text: "b" })
  expect(drafted({ version: "1", was: "a" }, "a")).toBeUndefined()
})

test("what was written while it was saved is left, against what is in the file then", () => {
  expect(afterSave(draft, "b\n", "2")).toBeUndefined()
  expect(afterSave({ ...draft, text: "bc\n" }, "b\n", "2")).toEqual({ version: "2", was: "b\n", text: "bc\n" })
})

test("only another text in the file is a change of somebody else's", () => {
  expect(beside(draft, file("1", "a\n"))).toBe(draft)
  // Written anew with the same in it, also with the ends of lines that Windows has.
  expect(beside(draft, file("2", "a\r\n"))).toEqual({ ...draft, version: "2" })
  // It was saved, and the answer was lost.
  expect(beside(draft, file("2", "b\r\n"))).toBeUndefined()
  // The version it began with is kept: that is what tells.
  expect(beside(draft, file("2", "c\n"))).toBe(draft)
  expect(beside(draft, { kind: "missing", version: "missing" })).toBe(draft)
})
