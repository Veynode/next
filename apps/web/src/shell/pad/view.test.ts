import { expect, test } from "bun:test"

import { fullScale, lookAt, seenOf } from "./view"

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

test("what is seen of a picture is where it is drawn, and no more than the frame has", () => {
  const [frame, picture] = [
    { width: 400, height: 300 },
    { width: 1600, height: 1000 },
  ]
  expect(seenOf(frame, picture, undefined)).toEqual({
    part: { x: 0, y: 0, width: 1600, height: 1000 },
    place: { x: 0, y: 25, width: 400, height: 250 },
  })
  expect(seenOf(frame, picture, { scale: 0.5, left: -100, top: -50 })).toEqual({
    part: { x: 200, y: 100, width: 800, height: 600 },
    place: { x: 0, y: 0, width: 400, height: 300 },
  })
})
