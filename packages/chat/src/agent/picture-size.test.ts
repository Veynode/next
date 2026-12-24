import { expect, test } from "bun:test"

import { copySize, madeHeight, rowOf, sentHeight } from "./picture-size"

const icon = { width: 64, height: 64 }
const small = { width: 240, height: 160 }
const shot = { width: 1440, height: 900 }
const phone = { width: 1179, height: 2556 }
const strip = { width: 1700, height: 100 }
const photo = { width: 4032, height: 3024 }

// The numbers are those of Claude's app, measured with the same pictures.
test("one picture that was sent is drawn whole and no larger than it is, in a tile that can be pressed", () => {
  const heights = (room: number) => [icon, small, shot, phone, strip, photo].map((one) => sentHeight([one], room))
  expect(heights(720)).toEqual([120, 160, 300, 320, 120, 320])
  expect(heights(342)).toEqual([120, 160, 213.75, 320, 120, 256.5])
  expect(sentHeight([undefined], 720)).toBe(120)
})

test("several are as high as each other, side by side as far as there is room", () => {
  expect(sentHeight([shot, phone], 720)).toBe(120)
  expect(sentHeight([shot, phone, small, strip, photo, icon], 720)).toBe(248)
  expect(sentHeight([shot, phone, small, strip, photo, icon], 342)).toBe(504)
})

test("one or two of the agent's fill the width, and no more than their own height", () => {
  expect(madeHeight([shot], 720)).toBe(400)
  expect(madeHeight([shot], 342)).toBeCloseTo(341 / 1.6)
  expect(madeHeight([icon], 720)).toBe(120)
  expect(madeHeight([shot, shot], 720)).toBeCloseTo((720 - 13) / 3.2)
  // The narrow one keeps some width.
  expect(madeHeight([strip, phone], 342)).toBeCloseTo((342 - 13 - 48) / 3)
  expect(rowOf([strip, phone]).ratios).toEqual([3, 1179 / 2556])
  // Where they would be too low side by side, they stand one under the other.
  expect(madeHeight([strip, strip], 342)).toBe(156)
  expect(madeHeight([shot, shot], 342)).toBeCloseTo((342 - 13) / 3.2)
})

test("more are tiles", () => {
  expect(madeHeight([shot, phone, small], 720)).toBe(150)
  expect(madeHeight([shot, phone, small, strip], 720)).toBe(312)
  expect(madeHeight([shot, phone, small, strip], 342)).toBeCloseTo((165 * 3) / 2 + 12)
})

test("a copy of a high picture is as wide as a tile needs it", () => {
  expect([shot, phone, { width: 390, height: 9000 }, {}].map((one) => copySize(one).height)).toEqual([
    1200, 1301, 8000, 1200,
  ])
})
