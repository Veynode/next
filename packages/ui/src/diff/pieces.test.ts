import { describe, expect, test } from "bun:test"

import { linePieces } from "./pieces"

describe("linePieces", () => {
  test("plain line, no mark: one piece", () =>
    expect(linePieces("abc", undefined, undefined)).toEqual([
      { text: "abc", color: undefined, fontStyle: undefined, marked: false },
    ]))
  test("a mark cuts the line", () =>
    expect(linePieces("total = 100", undefined, [8, 11])?.map((p) => [p.text, p.marked])).toEqual([
      ["total = ", false],
      ["100", true],
    ]))
  test("a mark across tokens keeps each token's colour", () => {
    const tokens = [
      { content: "x = ", color: "#111" },
      { content: "12", color: "#222" },
      { content: "3", color: "#333" },
    ]
    expect(linePieces("x = 123", tokens, [5, 7])?.map((p) => [p.text, p.color, p.marked])).toEqual([
      ["x = ", "#111", false],
      ["1", "#222", false],
      ["2", "#222", true],
      ["3", "#333", true],
    ])
  })
  test("tokens that do not spell the line are refused", () =>
    expect(linePieces("abc", [{ content: "ab" }], undefined)).toBeUndefined())
})
