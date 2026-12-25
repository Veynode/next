import { expect, test } from "bun:test"

import {
  fitted,
  give,
  giveScale,
  glided,
  homeOf,
  isNotch,
  leaves,
  notchesOf,
  restOf,
  scaledAt,
  scalesOf,
  Speedometer,
  snapsTo,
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

test("a click of a mouse's wheel is told from a trackpad", () => {
  const wheel = (deltaY: number, wheelDeltaY: number, deltaMode = 0) => ({ deltaX: 0, deltaY, deltaMode, wheelDeltaY })
  expect(isNotch(wheel(100, -120))).toBe(true)
  expect(isNotch(wheel(4, -120))).toBe(true)
  expect(isNotch(wheel(3, 0, 1))).toBe(true)
  expect(isNotch(wheel(40, -120))).toBe(false)
  expect(isNotch(wheel(7, -21))).toBe(false)
})

test("a screenshot of a whole page is as wide as it can be read, and one of a phone is shown whole", () => {
  const desk = { width: 1440, height: 900 }
  const home = (picture: { width: number; height: number }, stage: typeof desk, grow: boolean) => {
    const fit = fitted(picture, stage, grow)
    return fit.width * homeOf(picture, fit, stage, grow)
  }
  expect(home({ width: 1170, height: 10128 }, phone, true)).toBeCloseTo(390)
  expect(home({ width: 1170, height: 10128 }, desk, false)).toBeCloseTo(960)
  expect(home({ width: 700, height: 10128 }, desk, false)).toBeCloseTo(700)
  const shot = { width: 1170, height: 2532 }
  expect(homeOf(shot, fitted(shot, desk, false), desk, false)).toBe(1)
})

test("a click of the wheel is one, whatever the px", () => {
  const wheel = { deltaX: 0, deltaMode: 0 }
  expect(notchesOf({ ...wheel, deltaY: 4, wheelDeltaY: -120 }).y).toBe(1)
  expect(notchesOf({ ...wheel, deltaY: -100, wheelDeltaY: 120 }).y).toBe(-1)
  expect(notchesOf({ ...wheel, deltaY: 3, deltaMode: 1 }).y).toBe(1)
})

/** As `SnapFlingCurve` in Chromium has it. */
function chromes(from: number, goal: number, times: readonly number[]) {
  const way = Math.abs(goal - from)
  const frames = Math.ceil(-Math.log(1 - way * (1 - 1 / 0.92)) / Math.log(0.92))
  const whole = way / (1 - 0.92 ** frames)
  return times.map((time) => {
    const gone = Math.min(way, whole * (1 - 0.92 ** (time / 16 + 1)))
    return { at: from + gone * Math.sign(goal - from), time }
  })
}

test("the way of Chrome to a snap point is known from a finger that goes there", () => {
  for (const hz of [60, 120]) {
    const times = [0, 1, 2, 3].map((i) => (i * 1000) / hz)
    expect(snapsTo(1300, chromes(150, 1300, times))).toBe(true)
    expect(snapsTo(0, chromes(1100, 0, times))).toBe(true)
    // At one speed, and slowing down in other ways.
    for (const speed of [0.3, 1, 3]) {
      expect(
        snapsTo(
          1300,
          times.map((time) => ({ at: 150 + speed * time, time })),
        ),
      ).toBe(false)
      for (const rate of [0.003, 0.01])
        expect(
          snapsTo(
            1300,
            times.map((time) => ({ at: 150 + (speed * (1 - Math.exp(-rate * time))) / rate, time })),
          ),
        ).toBe(false)
    }
  }
})
