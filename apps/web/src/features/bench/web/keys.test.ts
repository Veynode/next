import { expect, test } from "bun:test"

import { ALT, CONTROL, editingOf, META, modifiersOf, SHIFT } from "./keys"

const held = (keys: object) => ({ altKey: false, ctrlKey: false, metaKey: false, shiftKey: false, ...keys })

test("the key for shortcuts is that of the page's computer", () => {
  expect(modifiersOf(held({ metaKey: true, shiftKey: true }), true, true)).toBe(META | SHIFT)
  expect(modifiersOf(held({ metaKey: true }), true, false)).toBe(CONTROL)
  expect(modifiersOf(held({ ctrlKey: true }), false, true)).toBe(META)
  expect(modifiersOf(held({ ctrlKey: true, altKey: true }), false, false)).toBe(CONTROL | ALT)
})

test("a page on a Mac is told what a key does in a text", () => {
  expect(editingOf("ArrowLeft", META | SHIFT, true)).toBe("moveToLeftEndOfLineAndModifySelection")
  expect(editingOf("Backspace", ALT, true)).toBe("deleteWordBackward")
  expect(editingOf("ArrowLeft", CONTROL, false)).toBeUndefined()
  expect(editingOf("Z", CONTROL | SHIFT, false)).toBe("redo")
  expect(editingOf("a", 0, true)).toBeUndefined()
})
