import type { DesktopSystem } from "@veynode/protocol"
import { atom } from "jotai"

import { savedAtom } from "../../shell/use-saved"
import { codeOf } from "./wire"

/** As the person reads the keys of each system, which is also what is pressed: see `codesOf`. */
export type Shortcut = { name: string } & Partial<Record<DesktopSystem, string>>

const NAMES: Partial<Record<string, string>> = {
  ...{ "⌘": "MetaLeft", "⇧": "ShiftLeft", "⌃": "ControlLeft", "⌥": "AltLeft" },
  ...{ Ctrl: "ControlLeft", Shift: "ShiftLeft", Alt: "AltLeft" },
  ...{ "←": "ArrowLeft", "→": "ArrowRight", "↑": "ArrowUp", "↓": "ArrowDown", "⌫": "Backspace", Esc: "Escape" },
}
/** The keys of "⇧⌘Z" or "Ctrl+Shift+Z", in the order they go down. */
export function codesOf(keys: string): string[] {
  const parts = keys.includes("+") ? keys.split("+") : (keys.match(/[⌘⇧⌃⌥]|[^⌘⇧⌃⌥]+/gu) ?? [])
  return parts.map((part) => NAMES[part] ?? codeOf(part) ?? part)
}

export const PASTE = { mac: "⌘V", linux: "Ctrl+V" }

export const SHORTCUTS: { title: string; shortcuts: Shortcut[] }[] = [
  {
    title: "Edit",
    shortcuts: [
      { name: "Copy", mac: "⌘C", linux: "Ctrl+C" },
      { name: "Paste", ...PASTE },
      { name: "Cut", mac: "⌘X", linux: "Ctrl+X" },
      { name: "Undo", mac: "⌘Z", linux: "Ctrl+Z" },
      { name: "Redo", mac: "⇧⌘Z", linux: "Ctrl+Shift+Z" },
      { name: "Select all", mac: "⌘A", linux: "Ctrl+A" },
      { name: "Find", mac: "⌘F", linux: "Ctrl+F" },
      { name: "Save", mac: "⌘S", linux: "Ctrl+S" },
      { name: "Print", mac: "⌘P", linux: "Ctrl+P" },
      { name: "Delete word", mac: "⌥⌫", linux: "Ctrl+⌫" },
    ],
  },
  {
    title: "Windows and tabs",
    shortcuts: [
      { name: "Switch app", mac: "⌘Tab", linux: "Alt+Tab" },
      { name: "New window", mac: "⌘N", linux: "Ctrl+N" },
      { name: "Close window", mac: "⌘W", linux: "Ctrl+W" },
      { name: "Minimize", mac: "⌘M" },
      { name: "Quit app", mac: "⌘Q", linux: "Alt+F4" },
      { name: "New tab", mac: "⌘T", linux: "Ctrl+T" },
      { name: "Next tab", mac: "⌃Tab", linux: "Ctrl+Tab" },
      { name: "Previous tab", mac: "⌃⇧Tab", linux: "Ctrl+Shift+Tab" },
      { name: "Reopen tab", mac: "⇧⌘T", linux: "Ctrl+Shift+T" },
      { name: "Address bar", mac: "⌘L", linux: "Ctrl+L" },
      { name: "Reload", mac: "⌘R", linux: "F5" },
      { name: "Back", mac: "⌘←", linux: "Alt+←" },
      { name: "Forward", mac: "⌘→", linux: "Alt+→" },
    ],
  },
  {
    title: "Terminal",
    shortcuts: [
      { name: "Interrupt", mac: "⌃C", linux: "Ctrl+C" },
      { name: "End input", mac: "⌃D", linux: "Ctrl+D" },
      { name: "Suspend", mac: "⌃Z", linux: "Ctrl+Z" },
      { name: "Clear screen", mac: "⌃L", linux: "Ctrl+L" },
      { name: "Search history", mac: "⌃R", linux: "Ctrl+R" },
      { name: "Clear line", mac: "⌃U", linux: "Ctrl+U" },
      { name: "Line start", mac: "⌃A", linux: "Ctrl+A" },
      { name: "Line end", mac: "⌃E", linux: "Ctrl+E" },
      { name: "Copy text", linux: "Ctrl+Shift+C" },
      { name: "Paste text", linux: "Ctrl+Shift+V" },
    ],
  },
  {
    title: "System",
    shortcuts: [
      { name: "Search", mac: "⌘Space" },
      { name: "All windows", mac: "⌃↑" },
      { name: "Show desktop", mac: "F11" },
      { name: "Screenshot", mac: "⇧⌘5" },
      { name: "Force quit", mac: "⌥⌘Esc" },
      { name: "Lock screen", mac: "⌃⌘Q" },
    ],
  },
]

/** The keys a phone's keyboard does not have, besides those that are always under the picture. */
export const MORE_KEYS = "Home End PageUp PageDown Delete F1 F2 F3 F4 F5 F6 F7 F8 F9 F10 F11 F12".split(" ")

const RECENT = 3
/** The names of those that were used last. */
const recentAtom = savedAtom<string[]>("desktop-shortcuts", (saved) =>
  Array.isArray(saved) ? saved.filter((name) => typeof name === "string") : [],
)
/** The ones that were used last, the newest first. Writing one adds it. */
export const recentShortcutsAtom = atom(
  (get) => {
    const all = SHORTCUTS.flatMap(({ shortcuts }) => shortcuts)
    return get(recentAtom).flatMap((name) => all.filter((shortcut) => shortcut.name === name))
  },
  (get, set, { name }: Shortcut) =>
    set(recentAtom, [name, ...get(recentAtom).filter((other) => other !== name)].slice(0, RECENT)),
)

/** The desktop that the person controls on the page, for the dialogs over it. */
export type OpenDesktop = {
  name: string
  system: DesktopSystem
  /** Presses these keys together. */
  press: (codes: readonly string[]) => void
  /** Puts this into its clipboard, or gives the text that is there. */
  clipboard: (text?: string) => Promise<string>
}
export const openDesktopAtom = atom<OpenDesktop | undefined>(undefined)
