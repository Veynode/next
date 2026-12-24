import { expect, test } from "bun:test"

import { fingersOn } from "./fingers"

test("numbers the fingers from 0, whatever the browser calls them, and keeps the number while one is down", () => {
  const fingers = fingersOn()
  fingers.put(-856797328, { x: 1, y: 1 })
  fingers.put(1903245571, { x: 5, y: 5 })
  fingers.put(1903245571, { x: 6, y: 5 })
  expect(fingers.points()).toEqual([
    { id: 0, x: 1, y: 1 },
    { id: 1, x: 6, y: 5 },
  ])

  fingers.lift(-856797328)
  fingers.put(77, { x: 9, y: 9 })
  expect(fingers.points()).toEqual([
    { id: 1, x: 6, y: 5 },
    { id: 0, x: 9, y: 9 },
  ])
})
