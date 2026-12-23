import { expect, test } from "bun:test"
import { enterSends } from "./enter-sends"

const enter = { key: "Enter", shiftKey: false, isComposing: false, keyCode: 13 }

test("Return sends on a hardware keyboard, Shift+Return and other keys do not", () => {
  expect(enterSends(enter, false)).toBe(true)
  expect(enterSends({ ...enter, shiftKey: true }, false)).toBe(false)
  expect(enterSends({ ...enter, key: "a", keyCode: 65 }, false)).toBe(false)
})

test("Return on the screen's keyboard is a new line", () => {
  expect(enterSends(enter, true)).toBe(false)
})

test("Return that takes a word from an input method does not send, in Safari either", () => {
  expect(enterSends({ ...enter, isComposing: true, keyCode: 229 }, false)).toBe(false)
  expect(enterSends({ ...enter, isComposing: false, keyCode: 229 }, false)).toBe(false)
})
