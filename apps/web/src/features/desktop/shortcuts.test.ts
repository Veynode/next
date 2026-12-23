import { expect, test } from "bun:test"

import { codesOf, MORE_KEYS, SHORTCUTS } from "./shortcuts"
import { KEYS } from "./wire"

test("the keys of a shortcut are what the person reads", () => {
  expect(codesOf("⇧⌘Z")).toEqual(["ShiftLeft", "MetaLeft", "KeyZ"])
  expect(codesOf("Ctrl+Shift+Tab")).toEqual(["ControlLeft", "ShiftLeft", "Tab"])
  expect(codesOf("⇧⌘5")).toEqual(["ShiftLeft", "MetaLeft", "Digit5"])
  expect(codesOf("F11")).toEqual(["F11"])
  const all = SHORTCUTS.flatMap(({ shortcuts }) => shortcuts.flatMap(({ mac, linux }) => [mac, linux]))
  const codes = [...all.flatMap((keys) => (keys === undefined ? [] : codesOf(keys))), ...MORE_KEYS]
  expect(codes.filter((code) => KEYS[code] === undefined)).toEqual([])
})
