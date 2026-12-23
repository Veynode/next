/** As `Input` of the DevTools protocol counts them. */
export const ALT = 1
export const CONTROL = 2
export const META = 4
export const SHIFT = 8

type Held = Pick<KeyboardEvent, "altKey" | "ctrlKey" | "metaKey" | "shiftKey">
type Press = Held & Pick<KeyboardEvent, "key" | "code" | "keyCode" | "repeat" | "location">

/**
 * `isMac`: whether this device is one, and `there` whether the page's computer is. The key for shortcuts is ⌘ on one and
 * Control on the other, and the page waits for its own.
 */
export function modifiersOf({ altKey, ctrlKey, metaKey, shiftKey }: Held, isMac: boolean, there: boolean): number {
  const [control, meta] = isMac === there ? [ctrlKey, metaKey] : isMac ? [ctrlKey || metaKey, false] : [false, ctrlKey]
  return (altKey ? ALT : 0) | (control ? CONTROL : 0) | (meta ? META : 0) | (shiftKey ? SHIFT : 0)
}

/** On a Mac the system says what a key does in a text, and a page that nobody sees has no system to ask. */
const WORDS: Record<string, string> = {
  ...{ ArrowLeft: "moveWordLeft", ArrowRight: "moveWordRight" },
  ...{ ArrowUp: "moveToBeginningOfParagraph", ArrowDown: "moveToEndOfParagraph" },
}
const ENDS: Record<string, string> = {
  ...{ ArrowLeft: "moveToLeftEndOfLine", ArrowRight: "moveToRightEndOfLine" },
  ...{ ArrowUp: "moveToBeginningOfDocument", ArrowDown: "moveToEndOfDocument" },
}
const STEPS: Record<string, string> = {
  ...{ ArrowLeft: "moveLeft", ArrowRight: "moveRight", ArrowUp: "moveUp", ArrowDown: "moveDown" },
}

/** What the key does to a text, for those that need to be told. */
export function editingOf(key: string, modifiers: number, there: boolean): string | undefined {
  const main = there ? META : CONTROL
  const letter = key.toLowerCase()
  if ((modifiers & ~SHIFT) === main) {
    if (letter === "a") return "selectAll"
    if (letter === "z") return modifiers & SHIFT ? "redo" : "undo"
  }
  if (!there) return undefined
  if (key === "Backspace")
    return modifiers & META ? "deleteToBeginningOfLine" : modifiers & ALT ? "deleteWordBackward" : "deleteBackward"
  if (key === "Delete") return modifiers & ALT ? "deleteWordForward" : "deleteForward"
  const moves = (modifiers & META ? ENDS : modifiers & ALT ? WORDS : STEPS)[key]
  return moves && `${moves}${modifiers & SHIFT ? "AndModifySelection" : ""}`
}

/** A key that goes down or up, as the page is to have it. */
export function pressOf(down: boolean, press: Press, modifiers: number, there: boolean) {
  const { key, code, keyCode, repeat, location } = press
  const isShortcut = (modifiers & (CONTROL | META)) !== 0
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
