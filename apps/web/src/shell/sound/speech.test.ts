import { expect, test } from "bun:test"

import { speech } from "./speech"

test("a microphone at another rate is heard as fast as it speaks, without a jump between its blocks", () => {
  const said: number[] = []
  const hear = speech(44_100, (chunk) => said.push(...chunk))
  // A second that goes evenly from silent to loud, in the blocks a browser gives.
  for (let from = 0; from < 44_100; from += 128)
    hear(Float32Array.from({ length: 128 }, (_, i) => Math.min(1, (from + i) / 44_100)))
  expect(Math.abs(said.length - 48_000)).toBeLessThanOrEqual(960)
  expect(said.every((value, i) => i === 0 || [0, 1].includes(value - said[i - 1]!))).toBe(true)
})
