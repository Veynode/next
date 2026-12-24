/** What a soft keyboard types into, for another computer. Some tell nothing of a delete in an empty field. */
export function fillField(field: HTMLTextAreaElement) {
  field.value = "  "
  field.setSelectionRange(1, 1)
}

type SoftKey = "Backspace" | "Delete" | "Enter"

/** Held down, Backspace takes words and lines on some. There it is one character each time. */
const KEYS: Record<string, SoftKey> = {
  deleteContentBackward: "Backspace",
  deleteWordBackward: "Backspace",
  deleteSoftLineBackward: "Backspace",
  deleteHardLineBackward: "Backspace",
  deleteContentForward: "Delete",
  deleteWordForward: "Delete",
  insertLineBreak: "Enter",
  insertParagraph: "Enter",
}
/** The key behind what is told as `inputType`: a soft keyboard names no key, only what it does. */
export const softKeyOf = (inputType: string): SoftKey | undefined => KEYS[inputType]
