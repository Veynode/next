import { expect, test } from "bun:test"

import { firstFrom, linesOf, placesInFile } from "./places"

const FILE = linesOf("const a = 1\r\n\tlet  Const = a, const2\n\nÉté const\n")

test("finds each place of a file with its line, whatever its capitals, and with the spaces that are typed", () => {
  expect(placesInFile(FILE, "const").places).toEqual([
    { line: 1, from: 0, nth: 0 },
    { line: 2, from: 6, nth: 0 },
    { line: 2, from: 17, nth: 1 },
    { line: 4, from: 4, nth: 0 },
  ])
  expect(placesInFile(FILE, "let  const").places).toEqual([{ line: 2, from: 1, nth: 0 }])
  expect(placesInFile(FILE, "let const").places).toEqual([])
  expect(placesInFile(FILE, "").places).toEqual([])
})

test("says that there are more than it counts", () => {
  const { places, more } = placesInFile(["a".repeat(3000)], "a")
  expect([places.length, more]).toEqual([1000, true])
  const many = placesInFile(
    Array.from({ length: 12_000 }, () => "a"),
    "a",
  )
  expect([many.places.at(-1)?.line, many.more]).toEqual([10_001, true])
})

test("begins at the first place from where the reader is, or at the first of all after the last", () => {
  const { places } = placesInFile(FILE, "const")
  expect(firstFrom(places, { line: 2, from: 7 })).toBe(2)
  expect(firstFrom(places, { line: 3, from: 0 })).toBe(3)
  expect(firstFrom(places, { line: 5, from: 0 })).toBe(0)
})
