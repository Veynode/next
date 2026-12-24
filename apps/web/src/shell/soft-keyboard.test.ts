import { expect, test } from "bun:test"

import { softKeyOf } from "./soft-keyboard"

test("a soft keyboard that deletes a word or a line presses the key that deletes, and text is no key", () => {
  for (const what of ["Content", "Word", "SoftLine", "HardLine"])
    expect(softKeyOf(`delete${what}Backward`)).toBe("Backspace")
  expect(softKeyOf("deleteWordForward")).toBe("Delete")
  expect(softKeyOf("insertParagraph")).toBe("Enter")
  expect(softKeyOf("insertText")).toBeUndefined()
})
