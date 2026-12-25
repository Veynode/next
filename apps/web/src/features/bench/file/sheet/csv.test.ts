import { expect, test } from "bun:test"

import { readCsv } from "./csv"

const texts = (csv: string) => readCsv(csv).rows.map((row) => row!.map((cell) => cell?.text))

test("a quoted cell keeps its commas, quotes and lines", () => {
  expect(texts('name,note\r\n"Li, Wei","said ""yes""\nand left"\r\n')).toEqual([
    ["name", "note"],
    ["Li, Wei", 'said "yes"\nand left'],
  ])
})

test("the delimiter is what the first line has most of, outside of quotes", () => {
  expect(texts('"a,b,c";d;e\n1,5;2;3')).toEqual([
    ["a,b,c", "d", "e"],
    ["1,5", "2", "3"],
  ])
})

test("empty cells stay, also the last one, and a file cut within quotes still shows", () => {
  expect(texts("a,,\n,b,")).toEqual([
    ["a", "", ""],
    ["", "b", ""],
  ])
  expect(texts('a,b\n1,"not clos')).toEqual([
    ["a", "b"],
    ["1", "not clos"],
  ])
})
