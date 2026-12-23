import { expect, test } from "bun:test"

import { within } from "./smaller"

test("a photo keeps its shape, and one that is small enough its size", () => {
  expect(within({ width: 8064, height: 6048 })).toEqual({ width: 2576, height: 1932 })
  expect(within({ width: 3024, height: 4032 })).toEqual({ width: 1932, height: 2576 })
  expect(within({ width: 2576, height: 100 })).toEqual({ width: 2576, height: 100 })
  // A line has a height, however much smaller it gets.
  expect(within({ width: 30_000, height: 2 })).toEqual({ width: 2576, height: 1 })
})
