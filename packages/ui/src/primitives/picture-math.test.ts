import { expect, test } from "bun:test"

import {
  fitted,
  give,
  giveScale,
  glided,
  leaves,
  restOf,
  scaledAt,
  scalesOf,
  Speedometer,
  sprung,
  turnOf,
  ungive,
  ungiveScale,
} from "./picture-math"

const phone = { width: 390, height: 844 }

test("a small picture grows to the stage only where it should", () => {
  const icon = { width: 39, height: 39 }
  expect(fitted(icon, phone, true)).toEqual({ width: 390, height: 390 })
  expect(fitted(icon, phone, false)).toEqual(icon)
})

test("a double tap fills the stage with a long picture, and leaves a small one at three times", () => {
  const long = { width: 1170, height: 10128 }
  const fit = fitted(long, phone, true)
  expect(fit.width * scalesOf(long, fit, phone).double).toBeCloseTo(390)
  const icon = { width: 39, height: 39 }
  expect(scalesOf(icon, icon, phone)).toEqual({ double: 3, most: 3 })
})

test("two fingers get to the picture's own pixels", () => {
  const photo = { width: 3900, height: 3900 }
  expect(scalesOf(photo, fitted(photo, phone, true), phone).most).toBe(10)
})

test("what is under the fingers stays under them", () => {
  const view = { scale: 1.5, x: 20, y: -30 }
  const from = { x: 50, y: 60 }
  const to = { x: 80, y: 10 }
  const next = scaledAt(view, from, to, 2.5)
  expect((to.x - next.x) / next.scale).toBeCloseTo((from.x - view.x) / view.scale)
  expect((to.y - next.y) / next.scale).toBeCloseTo((from.y - view.y) / view.scale)
})

test("a picture comes to rest without an empty edge, and in the middle where it is smaller than the stage", () => {
  const fit = { width: 390, height: 200 }
  expect(restOf({ scale: 2, x: 500, y: 40 }, { x: 0, y: 0 }, fit, phone, 3)).toEqual({ scale: 2, x: 195, y: 0 })
  expect(restOf({ scale: 0.6, x: 30, y: 40 }, { x: 0, y: 0 }, fit, phone, 3)).toEqual({ scale: 1, x: 0, y: 0 })
})

test("a pull past the end can be taken up again where it shows", () => {
  for (const pull of [-900, -20, 0, 5, 300]) expect(ungive(give(pull, 390), 390)).toBeCloseTo(pull)
  for (const scale of [0.4, 1, 2, 8]) expect(ungiveScale(giveScale(scale, 3), 3)).toBeCloseTo(scale)
  expect(give(1e6, 390)).toBeLessThan(390)
})

test("a flick turns the page, also a short one, and one back does not", () => {
  expect(turnOf(-20, -0.8, 390)).toBe(1)
  expect(turnOf(20, 0.8, 390)).toBe(-1)
  expect(turnOf(-200, 0.8, 390)).toBe(0)
  expect(turnOf(-200, 0, 390)).toBe(1)
  expect(turnOf(-100, 0, 390)).toBe(0)
})

test("a pull up or down closes when it is long or fast, and not when it goes back", () => {
  expect(leaves(200, 0, 844)).toBe(true)
  expect(leaves(-200, 0, 844)).toBe(true)
  expect(leaves(30, 1, 844)).toBe(true)
  expect(leaves(200, -1, 844)).toBe(false)
  expect(leaves(60, 0, 844)).toBe(false)
})

test("a movement is the same however many frames it has", () => {
  const start = { at: 100, speed: -0.5 }
  const inSteps = (step: (from: typeof start, ms: number) => typeof start) => {
    let now = start
    for (let i = 0; i < 12; i++) now = step(now, 8)
    return now
  }
  for (const step of [
    (from: typeof start, ms: number) => sprung(from, 0, 0.018, ms),
    (from: typeof start, ms: number) => glided(from, ms),
  ]) {
    const once = step(start, 96)
    const often = inSteps(step)
    expect(often.at).toBeCloseTo(once.at)
    expect(often.speed).toBeCloseTo(once.speed)
  }
})

test("only the end of a drag has a speed, and a finger that waited has none", () => {
  const meter = new Speedometer()
  for (let time = 0; time <= 200; time += 10) meter.add({ x: time < 100 ? 0 : time - 100, y: 0 }, time)
  expect(meter.at(200).x).toBeCloseTo(1)
  expect(meter.at(400)).toEqual({ x: 0, y: 0 })
})
