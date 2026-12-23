import { expect, test } from "bun:test"

import { originalOf } from "./in-page"

test("a place in a script is found in the file it was made of", () => {
  // Three lines: the first of a.ts, its second from the fifth letter on, and the fourth of b.ts.
  const map = { mappings: "AAAA;IACA;ACEA,IAAI", sources: ["a.ts", "b.ts"], sourceRoot: "src/" }
  expect(originalOf(map, 0, 0)).toEqual({ source: "src/a.ts", line: 0 })
  expect(originalOf(map, 1, 2)).toBeUndefined()
  expect(originalOf(map, 1, 9)).toEqual({ source: "src/a.ts", line: 1 })
  expect(originalOf(map, 2, 2)).toEqual({ source: "src/b.ts", line: 3 })
  expect(originalOf(map, 3, 0)).toBeUndefined()
  // Several in one, as Turbopack has it.
  const sections = [
    { offset: { line: 0, column: 0 }, map: { mappings: "AAAA", sources: ["c.ts"] } },
    { offset: { line: 10, column: 4 }, map },
  ]
  expect(originalOf({ sections }, 10, 5)).toEqual({ source: "src/a.ts", line: 0 })
  expect(originalOf({ sections }, 11, 5)).toEqual({ source: "src/a.ts", line: 1 })
})
