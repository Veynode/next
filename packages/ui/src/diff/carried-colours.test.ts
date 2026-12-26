import { expect, test } from "bun:test"

import { carried, colourer } from "./carried-colours"
import type { Coloured } from "./coloured"

const tokens = [
  { content: "const", color: "red" },
  { content: " a", color: "blue" },
]

test("what is typed looks as the letter before it, and the rest of the line stays as it was", () => {
  expect(carried(tokens, "consts a")).toEqual([
    { content: "const", color: "red" },
    { content: "s", color: "red" },
    { content: " a", color: "blue" },
  ])
  expect(carried(tokens, "con a")).toEqual([
    { content: "con", color: "red" },
    { content: " a", color: "blue" },
  ])
  expect(carried(tokens, "xyz")).toBeUndefined()
})

test("the lines after a new one keep their colours", () => {
  // Three lines of one piece each, every one in a colour of its own.
  const coloured: Coloured = {
    text: "a\nb\nb",
    looks: [{ color: "1" }, { color: "2" }, { color: "3" }],
    starts: Uint32Array.of(0, 2, 4),
    upTo: Uint32Array.of(1, 2, 3),
    pieces: Uint32Array.of(1, 0, 3, 1, 5, 2),
  }
  const of = colourer(coloured, ["a", "b", "b"], ["a", "x", "y", "b", "b"])
  expect([0, 1, 2, 3, 4].map((line) => of(line)?.[0]?.color)).toEqual(["1", undefined, undefined, "2", "3"])
})
