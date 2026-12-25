import { expect, test } from "bun:test"

import { deedOf } from "./shortcuts"

const press = (key: string, code: string, held: string) => ({
  ...{ key, code },
  ...{ ctrlKey: held.includes("c"), metaKey: held.includes("m"), shiftKey: held.includes("s") },
  altKey: held.includes("a"),
})

test("hears ⌘ on a Mac and Ctrl elsewhere, and neither with Alt or the other one", () => {
  expect(deedOf(press("o", "KeyO", "ms"), true, false)).toBe("new-chat")
  expect(deedOf(press("O", "KeyO", "cs"), false, false)).toBe("new-chat")
  expect(deedOf(press("O", "KeyO", "cs"), true, false)).toBeUndefined()
  expect(deedOf(press("O", "KeyO", "csa"), false, false)).toBeUndefined()
  expect(deedOf(press("o", "KeyO", "c"), false, false)).toBeUndefined()
})

test("finds a letter where the keyboard has it, and a Russian one by its place", () => {
  // Dvorak has K where others have V.
  expect(deedOf(press("K", "KeyV", "cs"), false, false)).toBe("next-waiting")
  expect(deedOf(press("T", "KeyK", "cs"), false, false)).toBeUndefined()
  expect(deedOf(press("Л", "KeyK", "cs"), false, false)).toBe("next-waiting")
})

test("knows the signs, whatever Shift makes of them", () => {
  expect(deedOf(press(">", "Period", "cs"), false, false)).toBe("next-tab")
  expect(deedOf(press(";", "Comma", "cs"), false, false)).toBe("previous-tab")
  // Dvorak has letters in their place, which other shortcuts of the browser use.
  expect(deedOf(press("v", "Period", "ms"), true, false)).toBeUndefined()
  expect(deedOf(press("W", "Comma", "cs"), false, false)).toBeUndefined()
  expect(deedOf(press(".", "KeyE", "ms"), true, false)).toBe("next-tab")
  expect(deedOf(press("<", "KeyW", "cs"), false, false)).toBe("previous-tab")
  // German: Shift+7 and Shift+ß.
  expect(deedOf(press("/", "Digit7", "cs"), false, false)).toBe("shortcuts")
  expect(deedOf(press("?", "Minus", "s"), false, false)).toBe("shortcuts")
})

test("leaves to the menu of the window what that has", () => {
  expect(deedOf(press("k", "KeyK", "ms"), true, true)).toBeUndefined()
  expect(deedOf(press("b", "KeyB", "m"), true, true)).toBe("sidebar")
})
