import { expect, test } from "bun:test"

import { isNumber } from "./whole-numbers"

test("a cell with one number in it, whatever is around that", () => {
  const text = (value: string) => ({ type: "text", value })
  const cell = (value: string) => ({ type: "td", children: [text(" "), { type: "strong", children: [text(value)] }] })
  const numbers = [
    "¥1,234,567,890.12",
    "+12.5%",
    "2026-12-24T10:55:12.345Z",
    "192.168.100.200:8080",
    "(3)",
    "12.5ms",
    "7",
  ]
  expect(numbers.filter((one) => !isNumber(cell(one)))).toEqual([])
  const others = ["", "—", "12 of 14", "v1.2.3", "a1b2c3d4", "2 files", "1".repeat(41)]
  expect(others.filter((one) => isNumber(cell(one)))).toEqual([])
})
