import { expect, test } from "bun:test"

import { speedOf } from "./finger"

test("a finger that rested before it left does not fling", () => {
  const trail = [
    { y: 100, time: 0 },
    { y: 60, time: 20 },
    { y: 20, time: 40 },
  ]
  expect(speedOf(trail, 45)).toBe(2)
  expect(speedOf(trail, 300)).toBe(0)
  expect(speedOf([{ y: 100, time: 0 }], 5)).toBe(0)
})
