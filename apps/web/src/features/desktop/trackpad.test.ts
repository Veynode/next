import { afterEach, beforeEach, expect, jest, test } from "bun:test"

import { AGAIN_MS, HOLD_MS, trackpad } from "./trackpad"

let did: string[] = []
const pad = (holds: "stays" | "again" = "stays") => {
  did = []
  const does = {
    move: (x: number, y: number) => did.push(`move ${x} ${y}`),
    scroll: (x: number, y: number) => did.push(`scroll ${x} ${y}`),
    zoom: (by: number) => did.push(`zoom ${by}`),
    click: (button: number) => did.push(`click ${button}`),
    hold: (down: boolean) => did.push(down ? "hold" : "let go"),
  }
  return trackpad(does, holds)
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
  on.move(1, { x: 10, y: 0 })
  on.up(1, false)
  jest.advanceTimersByTime(HOLD_MS)
  expect(did).toEqual(["click 1", "click 3", "move 10 0"])
})

test("a finger that stays holds the button until it leaves, whatever a second one does", () => {
  const on = pad()
  on.down(1, { x: 0, y: 0 })
  jest.advanceTimersByTime(HOLD_MS)
  on.down(2, { x: 50, y: 0 })
  on.move(2, { x: 90, y: 0 })
  on.move(1, { x: 2, y: 0 })
  on.up(2, false)
  on.up(1, false)
  expect(did).toEqual(["hold", "move 2 0", "let go"])
})

test("a button that is held is let go when the finger is lost, and when nobody listens any more", () => {
  for (const leave of [(on: ReturnType<typeof pad>) => on.up(1, true), (on: ReturnType<typeof pad>) => on.end()]) {
    const on = pad()
    on.down(1, { x: 0, y: 0 })
    jest.advanceTimersByTime(HOLD_MS)
    leave(on)
    expect(did).toEqual(["hold", "let go"])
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

test("with `again` a finger that comes back right after a tap drags, and one that only stays does nothing", () => {
  const on = pad("again")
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

test("with `again` a finger that rolls over its tip clicks, and one that does so slowly has moved", () => {
  const on = pad("again")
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

test("with `again` three fingers drag, by what they go together", () => {
  const on = pad("again")
  for (const id of [1, 2, 3]) on.down(id, { x: id * 50, y: 0 })
  for (const id of [1, 2, 3]) on.move(id, { x: id * 50, y: 30 })
  for (const id of [1, 2, 3]) on.up(id, false)
  expect(did).toEqual(["hold", "move 0 10", "move 0 10", "move 0 10", "let go"])
})
