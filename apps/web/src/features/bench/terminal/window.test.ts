import { expect, test } from "bun:test"

import { drag, follow } from "./window"

const window = { top: 0, height: 200, whole: 500 }
const line = (top: number) => ({ top, height: 20 })

test("shows the end, and the line that is typed in where that is elsewhere", () => {
  expect(follow(window, undefined)).toBe(300)
  expect(follow(window, line(480))).toBe(300)
  expect(follow({ ...window, top: 90 }, line(100))).toBe(90)
  expect(follow({ ...window, top: 300 }, line(200))).toBe(110)
  expect(follow({ ...window, top: 300 }, line(0))).toBe(0)
  expect(follow({ ...window, height: 500 }, line(0))).toBe(0)
})

test("a finger moves the window up to its edge, and the program with the rest", () => {
  expect(drag({ ...window, top: 300 }, -50)).toEqual({ top: 250, left: 0 })
  expect(drag({ ...window, top: 30 }, -50)).toEqual({ top: 0, left: -20 })
  expect(drag({ ...window, top: 290 }, 50)).toEqual({ top: 300, left: 40 })
  expect(drag({ top: 0, height: 500, whole: 500 }, -50)).toEqual({ top: 0, left: -50 })
})
