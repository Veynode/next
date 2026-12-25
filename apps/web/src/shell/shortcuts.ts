/** What a shortcut does. */
export type Deed =
  | "new-chat"
  | "search"
  | "find"
  | "next-waiting"
  | "next-tab"
  | "previous-tab"
  | "sidebar"
  | "shortcuts"

/**
 * `key`: the letter or sign, wherever a keyboard has it. `code`: the place on the keyboard, for signs that are another
 * one with Shift; where a keyboard has a letter there, the sign itself. `main`: with ⌘ on a Mac, with Ctrl elsewhere.
 */
type Combo = { key?: string; code?: string; main?: true; shift?: true }

type Shortcut = {
  deed: Deed
  name: string
  combo: Combo
  /** The window of `vn desktop` has it in its menu, with these keys (apps/node/src/main/window/seen.ts). */
  inWindow?: string
}

/**
 * All shortcuts that work everywhere. A browser keeps some keys for itself and gives a page the others first: Chrome
 * keeps N, T, W, Tab and the numbers, Firefox N, T, W, P and Q. None has Alt, which types letters on many keyboards.
 */
export const SHORTCUTS: Shortcut[] = [
  { deed: "new-chat", name: "New chat", combo: { key: "o", main: true, shift: true }, inWindow: "Main+N" },
  { deed: "search", name: "Search chats", combo: { key: "k", main: true } },
  { deed: "find", name: "Find in chat", combo: { key: "f", main: true } },
  {
    deed: "next-waiting",
    name: "Next chat that waits for you",
    combo: { key: "k", main: true, shift: true },
    inWindow: "Shift+Main+K",
  },
  { deed: "next-tab", name: "Next tab", combo: { code: "Period", main: true, shift: true }, inWindow: "Ctrl+Tab" },
  {
    deed: "previous-tab",
    name: "Previous tab",
    combo: { code: "Comma", main: true, shift: true },
    inWindow: "Shift+Ctrl+Tab",
  },
  { deed: "sidebar", name: "Show or hide the sidebar", combo: { key: "b", main: true } },
  { deed: "shortcuts", name: "Keyboard shortcuts", combo: { key: "/", main: true }, inWindow: "Main+/" },
  { deed: "shortcuts", name: "The same, outside a field", combo: { key: "?" } },
]

export const isMac = (): boolean => /Mac|iP(hone|ad|od)/.test(navigator.userAgent)

const SIGNS: Partial<Record<string, string>> = { Period: ".", Comma: "," }
const SHIFTED: typeof SIGNS = { Period: ">", Comma: "<" }

/** "Shift+Main+K" as this device writes it: ⇧⌘K, or Ctrl+Shift+K. */
export function written(keys: string, mac: boolean): string {
  const parts = keys.split("+")
  if (mac) return parts.map((part) => ({ Main: "⌘", Shift: "⇧", Ctrl: "⌃" })[part] ?? part).join("")
  const all = parts.map((part) => (part === "Main" ? "Ctrl" : part))
  return all.toSorted((a, b) => Number(b === "Ctrl") - Number(a === "Ctrl")).join("+")
}

export function keysOf({ combo, inWindow }: Shortcut, mac: boolean, isWindow: boolean): string {
  if (isWindow && inWindow !== undefined) return written(inWindow, mac)
  const { key, code = "", main, shift } = combo
  const sign = key?.toUpperCase() ?? SIGNS[code] ?? code
  return written([shift && "Shift", main && "Main", sign].filter(Boolean).join("+"), mac)
}

type Press = Pick<KeyboardEvent, "key" | "code" | "metaKey" | "ctrlKey" | "altKey" | "shiftKey">

function matches({ key, code, ...combo }: Combo, press: Press, mac: boolean): boolean {
  const [main, shift] = [combo.main === true, combo.shift === true]
  const [asked, other] = mac ? [press.metaKey, press.ctrlKey] : [press.ctrlKey, press.metaKey]
  if (asked !== main || other || press.altKey) return false
  if (code !== undefined) {
    if (press.shiftKey !== shift) return false
    if (press.code === code) return !/^[a-z]$/i.test(press.key)
    // Dvorak has the signs where others have E and W, and V and W in their place.
    return press.code.startsWith("Key") && [SIGNS[code], SHIFTED[code]].includes(press.key)
  }
  // Where a sign is, and whether with Shift, is another place on each keyboard.
  if (!/^[a-z]$/.test(key!)) return press.key === key
  if (press.shiftKey !== shift) return false
  // A keyboard that has no Latin letters, such as a Russian one, has them where they are on others.
  const letter = press.key.toLowerCase()
  return /^[a-z]$/.test(letter) ? letter === key : press.code === `Key${key!.toUpperCase()}`
}

/** What these keys do. `isWindow`: in the window of `vn desktop`, whose menu hears its own. */
export function deedOf(press: Press, mac: boolean, isWindow: boolean): Deed | undefined {
  return SHORTCUTS.find(({ combo, inWindow }) => !(isWindow && inWindow) && matches(combo, press, mac))?.deed
}
