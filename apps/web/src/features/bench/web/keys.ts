import { editingOf, MODIFIERS } from "@veynode/protocol/keys"

const { Alt, Control, Meta, Shift } = MODIFIERS

type Held = Pick<KeyboardEvent, "altKey" | "ctrlKey" | "metaKey" | "shiftKey">
type Press = Held & Pick<KeyboardEvent, "key" | "code" | "keyCode" | "repeat" | "location">

/**
 * `isMac`: whether this device is one, and `there` whether the page's computer is. The key for shortcuts is ⌘ on one and
 * Control on the other, and the page waits for its own.
 */
export function modifiersOf({ altKey, ctrlKey, metaKey, shiftKey }: Held, isMac: boolean, there: boolean): number {
  const [control, meta] = isMac === there ? [ctrlKey, metaKey] : isMac ? [ctrlKey || metaKey, false] : [false, ctrlKey]
  return (altKey ? Alt : 0) | (control ? Control : 0) | (meta ? Meta : 0) | (shiftKey ? Shift : 0)
}

/** A key that goes down or up, as the page is to have it. */
export function pressOf(down: boolean, press: Press, modifiers: number, there: boolean) {
  const { key, code, keyCode, repeat, location } = press
  const isShortcut = (modifiers & (Control | Meta)) !== 0
  const text = !down || isShortcut ? "" : key === "Enter" ? "\r" : [...key].length === 1 ? key : ""
  const command = down ? editingOf(key, modifiers, there) : undefined
  return {
    type: !down ? "keyUp" : text ? "keyDown" : "rawKeyDown",
    ...{ key, code, modifiers, location, autoRepeat: repeat },
    ...{ windowsVirtualKeyCode: keyCode, nativeVirtualKeyCode: keyCode },
    ...(text && { text, unmodifiedText: text }),
    ...(command && { commands: [command] }),
  }
}

/** The keys that soft keyboards tell only what they do of. */
const SOFT: Record<string, { key: string; keyCode: number }> = {
  deleteContentBackward: { key: "Backspace", keyCode: 8 },
  deleteWordBackward: { key: "Backspace", keyCode: 8 },
  deleteContentForward: { key: "Delete", keyCode: 46 },
  insertLineBreak: { key: "Enter", keyCode: 13 },
  insertParagraph: { key: "Enter", keyCode: 13 },
}
export function softPressOf(inputType: string): Press | undefined {
  const { key, keyCode } = SOFT[inputType] ?? {}
  if (key === undefined || keyCode === undefined) return undefined
  const none = { altKey: false, ctrlKey: false, metaKey: false, shiftKey: false }
  return { key, code: key, keyCode, repeat: false, location: 0, ...none }
}
