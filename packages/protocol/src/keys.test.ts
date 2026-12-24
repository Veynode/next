import { expect, test } from "bun:test";

import { editingOf, MODIFIERS } from "./keys";

test("a page on a Mac is told what a key does in a text", () => {
  const { Alt, Control, Meta, Shift } = MODIFIERS;
  expect(editingOf("ArrowLeft", Meta | Shift, true)).toBe("moveToLeftEndOfLineAndModifySelection");
  expect(editingOf("Backspace", Alt, true)).toBe("deleteWordBackward");
  expect(editingOf("ArrowLeft", Control, false)).toBeUndefined();
  expect(editingOf("Z", Control | Shift, false)).toBe("redo");
  expect(editingOf("a", 0, true)).toBeUndefined();
});
