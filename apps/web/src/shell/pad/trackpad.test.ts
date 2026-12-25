import { afterEach, beforeEach, describe, expect, jest, test } from "bun:test"

import { AGAIN_MS, HOLD_MS, trackpad, type Way } from "./trackpad"

let did: string[] = []
const pad = (swipes = false) => {
  did = []
  const does = {
    move: (x: number, y: number) => did.push(`move ${x} ${y}`),
    scroll: (x: number, y: number) => did.push(`scroll ${x} ${y}`),
    zoom: (by: number) => did.push(`zoom ${by}`),
    click: (button: number) => did.push(`click ${button}`),
    hold: (down: boolean) => did.push(down ? "hold" : "let go"),
    swipe: swipes ? (way: Way) => did.push(`swipe ${way}`) : undefined,
  }
  return trackpad(does)
}

beforeEach(() => void jest.useFakeTimers())
afterEach(() => void jest.useRealTimers())

test("a tap clicks, one of two fingers with the other button, and a move does neither", () => {
  const on = pad()
  on.down(1, { x: 0, y: 0 })
  on.move(1, { x: 3, y: 3 })
  on.up(1, false)
  on.down(1, { x: 0, y: 0 })
  on.down(2, { x: 90, y: 0 })
  on.up(1, false)
  on.up(2, false)
  on.down(1, { x: 0, y: 0 })
  on.move(1, { x: 20, y: 0 })
  on.up(1, false)
  jest.advanceTimersByTime(HOLD_MS)
  expect(did).toEqual(["click 1", "click 3", "move 20 0"])
})

test("a button that is held is let go when the finger is lost, and when nobody listens any more", () => {
  for (const leave of [(on: ReturnType<typeof pad>) => on.up(1, true), (on: ReturnType<typeof pad>) => on.end()]) {
    const on = pad()
    on.down(1, { x: 0, y: 0 })
    on.up(1, false)
    on.down(1, { x: 0, y: 0 })
    on.move(1, { x: 20, y: 0 })
    leave(on)
    expect(did).toEqual(["click 1", "hold", "move 20 0", "let go"])
  }
})

test("two fingers scroll when they go the same way, and zoom when they go apart, also when one stays", () => {
  const on = pad()
  on.down(1, { x: 0, y: 0 })
  on.down(2, { x: 0, y: 100 })
  on.move(1, { x: 0, y: 20 })
  expect(did).toEqual([])
  on.move(2, { x: 0, y: 120 })
  on.up(1, false)
  on.up(2, false)
  expect(did).toEqual(["scroll 0 -10"])
  did = []
  on.down(1, { x: 0, y: 0 })
  on.down(2, { x: 0, y: 100 })
  on.move(2, { x: 0, y: 200 })
  on.move(2, { x: 0, y: 100 })
  on.up(1, false)
  on.up(2, false)
  expect(did).toEqual(["zoom 2", "zoom 0.5"])
})

test("a finger that comes back right after a tap drags, and one that only stays does nothing", () => {
  const on = pad()
  const swipe = (x: number) => {
    on.down(1, { x, y: 0 })
    on.move(1, { x: x + 20, y: 0 })
    on.up(1, false)
  }
  const tap = () => {
    on.down(1, { x: 0, y: 0 })
    on.up(1, false)
  }
  on.down(1, { x: 0, y: 0 })
  jest.advanceTimersByTime(HOLD_MS)
  on.up(1, false)
  expect(did).toEqual([])
  tap()
  swipe(5)
  // A drag is over: the next one is a move again.
  swipe(5)
  expect(did).toEqual(["click 1", "hold", "move 20 0", "let go", "move 20 0"])
  did = []
  tap()
  jest.advanceTimersByTime(AGAIN_MS)
  swipe(5)
  tap()
  swipe(200)
  expect(did).toEqual(["click 1", "move 20 0", "click 1", "move 20 0"])
})

test("a finger that rolls over its tip clicks, and one that does so slowly has moved", () => {
  const on = pad()
  const roll = (ms: number) => {
    on.down(1, { x: 0, y: 0 })
    on.move(1, { x: 9, y: 0 })
    jest.advanceTimersByTime(ms)
    on.up(1, false)
    jest.advanceTimersByTime(AGAIN_MS)
  }
  roll(100)
  roll(300)
  expect(did).toEqual(["move 9 0", "click 1", "move 9 0"])
})

test("three fingers drag, by what they go together", () => {
  const on = pad()
  for (const id of [1, 2, 3]) on.down(id, { x: id * 50, y: 0 })
  for (const id of [1, 2, 3]) on.move(id, { x: id * 50, y: 30 })
  for (const id of [1, 2, 3]) on.up(id, false)
  expect(did).toEqual(["hold", "move 0 10", "move 0 10", "move 0 10", "let go"])
})

describe("three fingers", () => {
  type Go = { x?: number; y?: number }
  /** They land `apart` ms from each other, go in steps, each by its own or all by the same, and leave. */
  const go = (by: Go | Go[], { count = 3, apart = 20, back = false, lost = false } = {}) => {
    const on = pad(true)
    const ids = Array.from({ length: count }, (_, id) => id)
    for (const id of ids) {
      on.down(id, { x: id * 50, y: 0 })
      jest.advanceTimersByTime(apart)
    }
    for (const part of back ? [0.5, 1, 0.5, 0.1] : [0.25, 0.5, 0.75, 1])
      for (const id of ids) {
        const { x = 0, y = 0 } = Array.isArray(by) ? by[id]! : by
        on.move(id, { x: id * 50 + x * part, y: y * part })
      }
    for (const id of ids) on.up(id, lost)
    return did
  }

  test("swipe once, where they all go", () => {
    expect(go({ x: 10, y: -120 })).toEqual(["swipe up"])
    expect(go({ x: 10, y: 120 })).toEqual(["swipe down"])
    expect(go({ x: -120, y: 10 })).toEqual(["swipe left"])
    expect(go({ x: 120, y: 10 })).toEqual(["swipe right"])
  })

  test("do nothing when it was not meant: too short, aslant, back again, only one of them, more, taken away, a tap", () => {
    expect(go({ y: -50 })).toEqual([])
    expect(go({ x: 100, y: 90 })).toEqual([])
    expect(go({ y: -120 }, { back: true })).toEqual([])
    expect(go([{ y: -300 }, {}, {}])).toEqual([])
    expect(go([{ y: -120 }, { y: -120 }, { y: 120 }])).toEqual([])
    expect(go({ y: -120 }, { count: 4 })).toEqual([])
    expect(go({ y: -120 }, { lost: true })).toEqual([])
    expect(go({})).toEqual([])
  })

  test("a third one that comes while two scroll, or late, changes nothing for the two", () => {
    const on = pad(true)
    const both = (y: number) => {
      for (const id of [1, 2]) on.move(id, { x: id * 50, y })
    }
    for (const id of [1, 2]) on.down(id, { x: id * 50, y: 0 })
    both(-30)
    did = []
    on.down(3, { x: 150, y: 0 })
    on.move(3, { x: 150, y: -100 })
    both(-130)
    for (const id of [3, 2, 1]) on.up(id, false)
    expect(did).toEqual(["scroll 0 50", "scroll 0 50"])
    expect(go({ y: -120 }, { apart: 200 }).every((one) => one.startsWith("scroll"))).toBe(true)
  })
})
