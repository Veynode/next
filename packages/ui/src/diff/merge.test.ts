import { expect, test } from "bun:test"

import { merged } from "./merge"

const was = "a\nb\nc\nd\ne\nf\n"

test("what two have changed in different places is all there", () => {
  expect(merged(was, "a\nB\nc\nd\ne\nf\n", "a\nb\nc\nd\nf\n")).toBe("a\nB\nc\nd\nf\n")
  expect(merged(was, "0\na\nb\nc\nd\ne\nf\n", "a\nb\nc\nd\ne\nf\ng\n")).toBe("0\na\nb\nc\nd\ne\nf\ng\n")
  expect(merged(was, "a\nc\nd\ne\nf\n", "a\nb\nc\nd\nE\nx\nf\n")).toBe("a\nc\nd\nE\nx\nf\n")
  expect(merged(was, was, "new")).toBe("new")
})

test("in the same place, or right beside each other, nobody but the person can tell", () => {
  expect(merged(was, "a\nB\nc\nd\ne\nf\n", "a\nx\nc\nd\ne\nf\n")).toBeUndefined()
  expect(merged(was, "a\nB\nc\nd\ne\nf\n", "a\nb\nC\nd\ne\nf\n")).toBeUndefined()
  expect(merged(was, "a\nb\n1\nc\nd\ne\nf\n", "a\nb\n2\nc\nd\ne\nf\n")).toBeUndefined()
})
