import type { DesktopPicture, DesktopSystem, DesktopWindow } from "@veynode/protocol"
import { atom } from "jotai"

import { savedAtom } from "../../shell/use-saved"
import { codeOf } from "./wire"

/** As the person reads the keys of each system, which is also what is pressed: see `pressKeys`. */
export type Shortcut = { name: string } & Partial<Record<DesktopSystem, string>>

const NAMES: Partial<Record<string, string>> = {
  ...{ "⌘": "MetaLeft", "⇧": "ShiftLeft", "⌃": "ControlLeft", "⌥": "AltLeft" },
  ...{ Ctrl: "ControlLeft", Shift: "ShiftLeft", Alt: "AltLeft", Super: "MetaLeft", Print: "PrintScreen" },
  ...{ "←": "ArrowLeft", "→": "ArrowRight", "↑": "ArrowUp", "↓": "ArrowDown", "⌫": "Backspace", Esc: "Escape" },
}
/** The keys of "⇧⌘Z" or "Ctrl+Shift+Z", in the order they go down. */
export function codesOf(keys: string): string[] {
  const parts = keys.includes("+") ? keys.split("+") : (keys.match(/[⌘⇧⌃⌥]|[^⌘⇧⌃⌥]+/gu) ?? [])
  return parts.map((part) => NAMES[part] ?? codeOf(part) ?? part)
}

/** So long a system takes until it listens to what comes after a shortcut. */
const STEP_MS = 400
/** Presses a shortcut. After a space is what comes once the first is there, as in "⇧⌘4 Space". */
export function pressKeys(keys: string, press: (codes: readonly string[]) => void): void {
  for (const [i, step] of keys.split(" ").entries())
    if (i === 0) press(codesOf(step))
    else setTimeout(() => press(codesOf(step)), i * STEP_MS)
}

export const PASTE = { mac: "⌘V", linux: "Ctrl+V" }

export const SHORTCUTS: { title: string; shortcuts: Shortcut[] }[] = [
  {
    title: "Edit",
    shortcuts: [
      { name: "Copy", mac: "⌘C", linux: "Ctrl+C" },
      { name: "Paste", ...PASTE },
      { name: "Paste plain", mac: "⌥⇧⌘V", linux: "Ctrl+Shift+V" },
      { name: "Cut", mac: "⌘X", linux: "Ctrl+X" },
      { name: "Undo", mac: "⌘Z", linux: "Ctrl+Z" },
      { name: "Redo", mac: "⇧⌘Z", linux: "Ctrl+Shift+Z" },
      { name: "Select all", mac: "⌘A", linux: "Ctrl+A" },
      { name: "Find", mac: "⌘F", linux: "Ctrl+F" },
      { name: "Find next", mac: "⌘G", linux: "Ctrl+G" },
      { name: "Open", mac: "⌘O", linux: "Ctrl+O" },
      { name: "Save", mac: "⌘S", linux: "Ctrl+S" },
      { name: "Print", mac: "⌘P", linux: "Ctrl+P" },
      { name: "Delete word", mac: "⌥⌫", linux: "Ctrl+⌫" },
    ],
  },
  {
    title: "Windows and tabs",
    shortcuts: [
      { name: "Switch app", mac: "⌘Tab", linux: "Alt+Tab" },
      { name: "Switch window", mac: "⌘`", linux: "Alt+`" },
      { name: "New window", mac: "⌘N", linux: "Ctrl+N" },
      { name: "Close window", mac: "⌘W", linux: "Ctrl+W" },
      { name: "Full screen", mac: "⌃⌘F", linux: "F11" },
      { name: "Minimize", mac: "⌘M" },
      { name: "Hide app", mac: "⌘H" },
      { name: "Quit app", mac: "⌘Q", linux: "Alt+F4" },
      { name: "New tab", mac: "⌘T", linux: "Ctrl+T" },
      { name: "Next tab", mac: "⌃Tab", linux: "Ctrl+Tab" },
      { name: "Previous tab", mac: "⌃⇧Tab", linux: "Ctrl+Shift+Tab" },
      { name: "Reopen tab", mac: "⇧⌘T", linux: "Ctrl+Shift+T" },
      { name: "Address bar", mac: "⌘L", linux: "Ctrl+L" },
      { name: "Reload", mac: "⌘R", linux: "F5" },
      { name: "Back", mac: "⌘←", linux: "Alt+←" },
      { name: "Forward", mac: "⌘→", linux: "Alt+→" },
      { name: "Zoom in", mac: "⌘=", linux: "Ctrl+=" },
      { name: "Zoom out", mac: "⌘-", linux: "Ctrl+-" },
      { name: "Actual size", mac: "⌘0", linux: "Ctrl+0" },
      { name: "App settings", mac: "⌘," },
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
    // Those stay on that computer. "Add to Context" is for the chat.
    title: "Screenshots there",
    shortcuts: [
      { name: "Save screen", mac: "⇧⌘3", linux: "Shift+Print" },
      { name: "Save area", mac: "⇧⌘4" },
      { name: "Save window", mac: "⇧⌘4 Space", linux: "Alt+Print" },
      { name: "Copy screen", mac: "⌃⇧⌘3" },
      { name: "Copy area", mac: "⌃⇧⌘4" },
      { name: "Copy window", mac: "⌃⇧⌘4 Space" },
      { name: "Screenshot", mac: "⇧⌘5", linux: "Print" },
    ],
  },
  {
    title: "System",
    shortcuts: [
      { name: "Search", mac: "⌘Space", linux: "Super" },
      { name: "All windows", mac: "⌃↑" },
      { name: "App windows", mac: "⌃↓" },
      { name: "Space left", mac: "⌃←" },
      { name: "Space right", mac: "⌃→" },
      { name: "Show desktop", mac: "F11", linux: "Super+D" },
      { name: "Emoji", mac: "⌃⌘Space" },
      { name: "Force quit", mac: "⌥⌘Esc" },
      { name: "Lock screen", mac: "⌃⌘Q", linux: "Super+L" },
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

/** The chat beside a desktop, and what of the desktop can go into it. */
export type ChatBeside = {
  id: string
  /** Goes to its composer, where the desktop hides it. */
  show: () => void
  /** Of all that is shown now. */
  picture: () => Promise<Blob>
  /** Undefined: that computer takes no pictures of single windows. */
  windows: (() => Promise<DesktopWindow[]>) | undefined
  capture: (window: string) => Promise<DesktopPicture>
}

/** The desktop that the person controls on the page, for the dialogs over it. */
export type OpenDesktop = {
  name: string
  system: DesktopSystem
  /** Presses these keys together. */
  press: (codes: readonly string[]) => void
  /** Puts this into its clipboard, or gives the text that is there. */
  clipboard: (text?: string) => Promise<string>
  chat: ChatBeside | undefined
}
export const openDesktopAtom = atom<OpenDesktop | undefined>(undefined)
