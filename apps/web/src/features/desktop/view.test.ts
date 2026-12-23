import { expect, test } from "bun:test"

import { fullScale, lookAt, lookInto } from "./view"

const frame = { width: 400, height: 800 }
const picture = { width: 3200, height: 1600 }

test("the picture follows the pointer only when that comes near an edge, and never past its own", () => {
  const full = fullScale(frame, picture)
  const first = lookAt(frame, picture, { x: 0.5, y: 0.5 }, full)
  expect(first).toEqual({ scale: 0.5, left: -600, top: 0 })
  expect(lookAt(frame, picture, { x: 0.55, y: 0.5 }, full, first)).toEqual(first)
  expect(lookAt(frame, picture, { x: 0.6, y: 0.5 }, full, first).left).toBe(-660)
  expect(lookAt(frame, picture, { x: 1, y: 1 }, full, first).left).toBe(-1200)
})

test("the pointer stays where it is while the picture gets larger, and all of it is the least", () => {
  const at = { x: 0.5, y: 0.5 }
  const first = lookAt(frame, picture, at, 0.5)
  const { scale, left, top } = lookAt(frame, picture, at, 0.75, first)
  expect([left + at.x * picture.width * scale, top + at.y * picture.height * scale]).toEqual([200, 400])
  expect(lookAt(frame, picture, at, 0, first)).toEqual({ scale: 0.125, left: 0, top: 300 })
})

test("a window by itself fills the frame, stays as large over the keyboard, and does not go past its edges", () => {
  const screen = { width: 3000, height: 2000 }
  const part = { x: 0.4, y: 0, width: 0.2, height: 0.6 }
  const middle = { x: 200, y: 400 }
  const whole = lookInto(frame, frame, screen, part, 1, { x: 0.5, y: 0.3 }, middle)
  expect(whole).toEqual({ scale: 400 / 600, left: -800, top: 0 })
  const over = { width: 400, height: 500 }
  // The person has just pressed near its end.
  const typed = lookInto(over, frame, screen, part, 1, { x: 0.5, y: 0.55 }, { x: 200, y: 250 })
  expect(typed).toEqual({ scale: 400 / 600, left: -800, top: -300 })
  const large = lookInto(frame, frame, screen, part, 2, { x: 0.4, y: 0 }, { x: 0, y: 0 })
  expect([large.left, large.top]).toEqual([-1600, 0])
  // It goes 100 px over the edge.
  const menu = { x: 0.55, y: 0.1, width: 0.1, height: 0.1 }
  expect(lookInto(frame, frame, screen, part, 1, { x: 0.5, y: 0.3 }, middle, menu)).toEqual({ ...whole, left: -900 })
})
