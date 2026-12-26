import { expect, test } from "bun:test"

import { haveSent, nothingUnsent, type Sending, type Unsent } from "./unsent"

test("messages that fail together come back in the order they were written, whichever fails first", () => {
  const [one, two]: Sending[] = [
    { text: "one", attached: [], named: [{ name: "one", kind: "computer", on: "mini" }] },
    { text: "two", attached: [] },
  ]
  const both: Unsent = { ...nothingUnsent, text: "three", sending: [one!, two!] }
  for (const [first, last] of [
    [one!, two!],
    [two!, one!],
  ])
    expect(haveSent(haveSent(both, first!, false), last!, false).text).toBe("one\ntwo\nthree")
  expect(haveSent(haveSent(both, one!, false), two!, true)).toEqual({
    ...nothingUnsent,
    text: "one\nthree",
    named: one!.named,
  })
})
