import { afterEach, beforeEach, expect, jest, test } from "bun:test"

import { LostKeys, Modifiers } from "./lost-keys"

beforeEach(() => void jest.useFakeTimers())
afterEach(() => void jest.useRealTimers())

test("what is typed on across a pause does not count, until the person has stopped for a second", () => {
  const keys = new LostKeys()
  const type = (times: number, live: boolean) =>
    Array.from({ length: times }, () => {
      jest.advanceTimersByTime(300)
      return keys.counts(live)
    })
  expect(type(2, true)).toEqual([true, true])
  keys.pause()
  expect(type(5, false)).toEqual(Array(5).fill(false))
  expect(type(5, true)).toEqual(Array(5).fill(false))
  jest.advanceTimersByTime(1000)
  expect(type(2, true)).toEqual([true, true])
  // Nothing was typed in this one.
  keys.pause()
  jest.advanceTimersByTime(1500)
  expect(type(1, true)).toEqual([true])
})

test("a modifier that stays down across a pause goes with the next key, and is let go when it was told", () => {
  const modifiers = new Modifiers()
  const event = (...names: string[]) => ({ getModifierState: (name: string) => names.includes(name) })
  expect(modifiers.change("ControlLeft", true, true)).toBe(true)
  expect(modifiers.missing(event("Control"))).toEqual([])
  modifiers.released()
  expect(modifiers.missing(event("Control"))).toEqual(["ControlLeft"])
  expect(modifiers.missing(event("Control"))).toEqual([])
  // The key says that it is still down, and then that it is up, while nothing that is typed counts yet.
  expect(modifiers.change("ControlLeft", true, false)).toBe(true)
  expect(modifiers.change("ControlLeft", false, false)).toBe(true)
  // Pressed while nothing counts.
  expect(modifiers.change("ShiftRight", true, false)).toBe(false)
  expect(modifiers.missing(event("Shift"))).toEqual(["ShiftRight"])
  modifiers.released()
  // It was let go where this page did not hear of it.
  expect(modifiers.missing(event())).toEqual([])
  expect(modifiers.missing(event("Shift"))).toEqual([])
})
