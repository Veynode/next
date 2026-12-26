import { expect, test } from "bun:test"

import { frameRateOf } from "./frame-rate"

const after = (...gaps: number[]) => gaps.reduce((times, gap) => [...times, (times.at(-1) ?? 0) + gap], [0])

test("tells 120 frames a second from 60, in whole ms and with dropped frames", () => {
  expect(frameRateOf(after(8, 9, 8, 25, 8, 9, 8))).toBe("smooth")
  expect(frameRateOf(after(17, 16, 17, 50, 17, 16))).toBe("usual")
  expect(frameRateOf(after(33, 34, 33, 17, 33))).toBe("slow")
  expect(frameRateOf([5])).toBeUndefined()
})
