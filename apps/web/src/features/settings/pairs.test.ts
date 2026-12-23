import { expect, test } from "bun:test"

import { pairsOf } from "./pairs"

test("variables and headers, one on each line", () => {
  expect(pairsOf("TOKEN=a=b:c\n\n  Authorization: Bearer x y \nEMPTY=")).toEqual({
    TOKEN: "a=b:c",
    Authorization: "Bearer x y",
    EMPTY: "",
  })
  expect(pairsOf("")).toEqual({})
  expect(pairsOf("TOKEN=a\nnonsense")).toBeNull()
})
