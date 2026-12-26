import { expect, test } from "bun:test"

import { changedPairs, keptPairs, pairsOf } from "./pairs"

test("variables and headers, one on each line", () => {
  expect(pairsOf("TOKEN=a=b:c\n\n  Authorization: Bearer x y \nEMPTY=")).toEqual({
    TOKEN: "a=b:c",
    Authorization: "Bearer x y",
    EMPTY: "",
  })
  expect(pairsOf("")).toEqual({})
  expect(pairsOf("TOKEN=a\nnonsense")).toBeNull()
})

test("a value that nobody touched stays as it is, and one that was written is another", () => {
  for (const isRemote of [true, false]) {
    const field = `${keptPairs(["KEY", "TEAM"], isRemote)}\nNEW=1`
    expect(changedPairs(pairsOf(field)!)).toEqual({ KEY: null, TEAM: null, NEW: "1" })
  }
})
