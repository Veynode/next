import { expect, jest, test } from "bun:test"

import { codesOf, MORE_KEYS, pressKeys, SHORTCUTS } from "./shortcuts"
import { KEYS } from "./wire"

test("the keys of a shortcut are what the person reads", () => {
  expect(codesOf("⇧⌘Z")).toEqual(["ShiftLeft", "MetaLeft", "KeyZ"])
  expect(codesOf("Ctrl+Shift+Tab")).toEqual(["ControlLeft", "ShiftLeft", "Tab"])
  expect(codesOf("⇧⌘5")).toEqual(["ShiftLeft", "MetaLeft", "Digit5"])
  expect(codesOf("F11")).toEqual(["F11"])
  const all = SHORTCUTS.flatMap(({ shortcuts }) =>
    shortcuts.flatMap(({ mac, linux, windows }) => [mac, linux, windows]),
  )
  const codes = [...all.flatMap((keys) => (keys === undefined ? [] : keys.split(" ").flatMap(codesOf))), ...MORE_KEYS]
  expect(codes.filter((code) => KEYS[code] === undefined)).toEqual([])
})

test("the second step of a shortcut is pressed after the first, when that is there", () => {
  jest.useFakeTimers()
  try {
    const pressed: string[] = []
    pressKeys("⇧⌘4 Space", (codes) => pressed.push(codes.join("+")))
    expect(pressed).toEqual(["ShiftLeft+MetaLeft+Digit4"])
    jest.runAllTimers()
    expect(pressed).toEqual(["ShiftLeft+MetaLeft+Digit4", "Space"])
  } finally {
    jest.useRealTimers()
  }
})
