import { expect, test } from "bun:test"

import { ansiReader } from "./ansi"

const bits = [
  ..."\n,\n,\n,a,word ,中,\r,\r\n".split(","),
  ...["31", "0", "1", "2", "22", "39", "38;5;200", "38;2;1;2;3"].map((code) => `\x1b[${code}m`),
  "\x1b[K",
]

test("an output that is read as it grows is the same as one that is read at once", () => {
  let seed = 7
  const next = (to: number) => (seed = (seed * 1103515245 + 12345) % 2 ** 31) % to
  for (let output = 0; output < 20; output++) {
    const read = ansiReader()
    let text = ""
    for (let i = 0; i < 60; i++) {
      for (let n = 0; n < 12; n++) text += bits[next(bits.length)]
      // An escape may have come in part.
      const soFar = text.slice(0, text.length - next(3))
      expect(read(soFar)).toEqual(ansiReader()(soFar))
    }
  }
})

test("another output is read from its start, and what is full of a longer one is kept", () => {
  const read = ansiReader()
  const text = "\x1b[31mred\n".repeat(120)
  const before = read(text)
  expect(
    read(`${text}more\n`)
      .slice(0, 2)
      .map((lines, i) => lines === before[i]),
  ).toEqual([true, true])
  expect(read("other")).toEqual([[[{ content: "other", style: undefined }]]])
})
