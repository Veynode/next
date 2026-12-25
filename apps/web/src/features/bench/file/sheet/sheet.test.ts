import { expect, test } from "bun:test"

import { columnName, widthsOf } from "./sheet"

test("columns are named as in a spreadsheet", () => {
  expect([0, 25, 26, 51, 52, 701, 702].map(columnName)).toEqual(["A", "Z", "AA", "AZ", "BA", "ZZ", "AAA"])
})

test("a column has room for each of its numbers, however far down and narrow", () => {
  const rows = Array.from({ length: 1000 }, (_, row) => [{ text: String(10 ** Math.floor(row / 100)), isNumber: true }])
  const sheet = { rows, columns: 1, merges: [], frozen: 0, cut: false }
  expect(widthsOf({ ...sheet, widths: [] })).toEqual([10])
  expect(widthsOf({ ...sheet, widths: [3] })).toEqual([10])
})
