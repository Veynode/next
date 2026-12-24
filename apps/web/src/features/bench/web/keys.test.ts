import { MODIFIERS } from "@veynode/protocol/keys"
import { expect, test } from "bun:test"

import { modifiersOf } from "./keys"

const { Alt, Control, Meta, Shift } = MODIFIERS

const held = (keys: object) => ({ altKey: false, ctrlKey: false, metaKey: false, shiftKey: false, ...keys })

test("the key for shortcuts is that of the page's computer", () => {
  expect(modifiersOf(held({ metaKey: true, shiftKey: true }), true, true)).toBe(Meta | Shift)
  expect(modifiersOf(held({ metaKey: true }), true, false)).toBe(Control)
  expect(modifiersOf(held({ ctrlKey: true }), false, true)).toBe(Meta)
  expect(modifiersOf(held({ ctrlKey: true, altKey: true }), false, false)).toBe(Control | Alt)
})
