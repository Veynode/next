import { afterEach, expect, spyOn, test } from "bun:test"

import { glide, pushStick, speedOf, stickPlace, stickSpeed } from "./glide"

const steps = (...at: number[]) => at.map((one) => ({ x: 0, y: 10, at: one }))

test("it goes on as fast as the fingers went last, and not at all when they rested first", () => {
  expect(speedOf(steps(0, 10, 20), 25)).toEqual({ x: 0, y: 1 })
  // The slow beginning does not count.
  expect(speedOf(steps(0, 500, 510, 520), 525)).toEqual({ x: 0, y: 1 })
  expect(speedOf(steps(0, 10, 20), 100)).toEqual({ x: 0, y: 0 })
  expect(speedOf(steps(5), 6)).toEqual({ x: 0, y: 0 })
})

const own = { request: globalThis.requestAnimationFrame, cancel: globalThis.cancelAnimationFrame }
afterEach(
  () => void Object.assign(globalThis, { requestAnimationFrame: own.request, cancelAnimationFrame: own.cancel }),
)

test("it goes on after the first of two fingers has left, also when the second does, until a finger is back", async () => {
  let next: ((now: number) => void) | undefined
  Object.assign(globalThis, {
    requestAnimationFrame: (run: (now: number) => void) => ((next = run), 1),
    cancelAnimationFrame: () => (next = undefined),
  })
  let now = 0
  using _ = spyOn(performance, "now").mockImplementation(() => now)
  let gone = 0
  const rolls = glide((_, y) => (gone += y))
  rolls.by(0, 10)
  now += 2
  rolls.by(0, 10)
  rolls.leave()
  rolls.leave()
  next?.(now + 16)
  expect(gone).toBeGreaterThan(20)
  expect(rolls.stop()).toBe(true)
  expect(next).toBeUndefined()
  expect(rolls.stop()).toBe(false)
})

test("the second finger does not change how it goes on by moving on its way out, but by scrolling on", () => {
  let next: ((now: number) => void) | undefined
  Object.assign(globalThis, {
    requestAnimationFrame: (run: (now: number) => void) => ((next = run), 1),
    cancelAnimationFrame: () => (next = undefined),
  })
  let now = 0
  const clock = spyOn(performance, "now").mockImplementation(() => now)
  let gone = 0
  /** Two fingers scroll by 60 px, and one leaves. The other moves by `last`, `every` ms apart, and leaves. */
  const flick = (last: number[], every: number) => {
    gone = 0
    const rolls = glide((_, y) => (gone += y))
    const by = (y: number, ms: number) => {
      now += ms
      rolls.by(0, y)
    }
    for (const y of [10, 10, 10, 10, 10, 10]) by(y, 10)
    rolls.leave()
    for (const y of last) by(y, every)
    now += 5
    rolls.leave()
    const byHand = gone
    while (next) {
      const run: (now: number) => void = next
      next = undefined
      run((now += 16))
    }
    return { byHand, after: gone - byHand }
  }
  try {
    const { after } = flick([], 0)
    expect(after).toBeGreaterThan(200)
    for (const last of [[4], [4, 1], [1, 1, 0]]) {
      const other = flick(last, 8)
      expect(other.byHand).toBe(60)
      // The frames come at other moments.
      expect(Math.abs(other.after - after)).toBeLessThan(5)
    }
    // It goes on by hand, slowly, and rests there.
    expect(flick([1, 1, 1, 1], 120)).toEqual({ byHand: 64, after: 0 })
  } finally {
    clock.mockRestore()
  }
})

test("a stick that is pushed past its end turns back at once", () => {
  const out = pushStick({ x: 0, y: 0 }, { x: 0, y: 300 })
  expect(out.by.y).toBeCloseTo(56)
  const back = pushStick(out.from, { x: 0, y: 290 })
  expect(back.by.y).toBeCloseTo(46)
  expect(stickSpeed(back.by.y)).toBeLessThan(stickSpeed(out.by.y))
})

test("a stick that has not moved stays in its middle", () => {
  expect(pushStick({ x: 5, y: 5 }, { x: 5, y: 5 }).by).toEqual({ x: 0, y: 0 })
  expect(stickPlace({ x: 0, y: 0 })).toEqual({ x: 0, y: 0 })
})
