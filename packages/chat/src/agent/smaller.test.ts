import { expect, test } from "bun:test"

import { partsOf, within } from "./smaller"

test("a photo keeps its shape, and one that is small enough its size", () => {
  expect(within({ width: 8064, height: 6048 })).toEqual({ width: 2576, height: 1932 })
  expect(within({ width: 3024, height: 4032 })).toEqual({ width: 1932, height: 2576 })
  expect(within({ width: 2576, height: 100 })).toEqual({ width: 2576, height: 100 })
  // A line has a height, however much smaller it gets.
  expect(within({ width: 30_000, height: 2 })).toEqual({ width: 2576, height: 1 })
})

test("a long screenshot goes in parts that overlap and leave nothing out", () => {
  expect(partsOf({ width: 6048, height: 8064 })).toEqual([{ top: 0, height: 8064 }])
  expect(partsOf({ width: 1080, height: 2576 })).toEqual([{ top: 0, height: 2576 }])
  for (const height of [3400, 5089, 10_000, 60_001]) {
    const parts = partsOf({ width: 1080, height })
    expect(parts.length).toBeLessThanOrEqual(8)
    expect(parts[0]!.top).toBe(0)
    expect(parts.at(-1)!.top + parts.at(-1)!.height).toBe(height)
    for (const [i, part] of parts.slice(1).entries()) expect(parts[i]!.top + parts[i]!.height - part.top).toBe(64)
    // As sharp as it was, unless it is taller than eight can show.
    if (height < 20_000) expect(Math.max(...parts.map((part) => part.height))).toBeLessThanOrEqual(2576)
  }
})
