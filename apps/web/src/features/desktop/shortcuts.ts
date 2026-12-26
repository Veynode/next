import type { DesktopPicture, DesktopSystem, DesktopWindow } from "@veynode/protocol"
import { atom } from "jotai"

import type { Box } from "../../shell/pad/view"
import { savedAtom } from "../../shell/use-saved"
import { codeOf } from "./wire"

/** As the person reads the keys of each system, which is also what is pressed: see `pressKeys`. */
export type Shortcut = { name: string } & Partial<Record<DesktopSystem, string>>

const NAMES: Partial<Record<string, string>> = {
  ...{ "⌘": "MetaLeft", "⇧": "ShiftLeft", "⌃": "ControlLeft", "⌥": "AltLeft" },
  ...{
    Ctrl: "ControlLeft",
    Shift: "ShiftLeft",
    Alt: "AltLeft",
    Super: "MetaLeft",
    Win: "MetaLeft",
    Print: "PrintScreen",
  },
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

export const PASTE = { mac: "⌘V", linux: "Ctrl+V", windows: "Ctrl+V" }

export const SHORTCUTS: { title: string; shortcuts: Shortcut[] }[] = [
  {
    title: "Edit",
    shortcuts: [
      { name: "Copy", mac: "⌘C", linux: "Ctrl+C", windows: "Ctrl+C" },
      { name: "Paste", ...PASTE },
      { name: "Paste plain", mac: "⌥⇧⌘V", linux: "Ctrl+Shift+V", windows: "Ctrl+Shift+V" },
      { name: "Cut", mac: "⌘X", linux: "Ctrl+X", windows: "Ctrl+X" },
      { name: "Undo", mac: "⌘Z", linux: "Ctrl+Z", windows: "Ctrl+Z" },
      { name: "Redo", mac: "⇧⌘Z", linux: "Ctrl+Shift+Z", windows: "Ctrl+Y" },
      { name: "Select all", mac: "⌘A", linux: "Ctrl+A", windows: "Ctrl+A" },
      { name: "Find", mac: "⌘F", linux: "Ctrl+F", windows: "Ctrl+F" },
      { name: "Find next", mac: "⌘G", linux: "Ctrl+G", windows: "F3" },
      { name: "Open", mac: "⌘O", linux: "Ctrl+O", windows: "Ctrl+O" },
      { name: "Save", mac: "⌘S", linux: "Ctrl+S", windows: "Ctrl+S" },
      { name: "Print", mac: "⌘P", linux: "Ctrl+P", windows: "Ctrl+P" },
      { name: "Delete word", mac: "⌥⌫", linux: "Ctrl+⌫", windows: "Ctrl+⌫" },
    ],
  },
  {
    title: "Windows and tabs",
    shortcuts: [
      { name: "Switch app", mac: "⌘Tab", linux: "Alt+Tab", windows: "Alt+Tab" },
      { name: "Switch window", mac: "⌘`", linux: "Alt+`" },
      { name: "New window", mac: "⌘N", linux: "Ctrl+N", windows: "Ctrl+N" },
      { name: "Close window", mac: "⌘W", linux: "Ctrl+W", windows: "Ctrl+W" },
      { name: "Full screen", mac: "⌃⌘F", linux: "F11", windows: "F11" },
      { name: "Minimize", mac: "⌘M", windows: "Win+↓" },
      { name: "Hide app", mac: "⌘H" },
      { name: "Quit app", mac: "⌘Q", linux: "Alt+F4", windows: "Alt+F4" },
      { name: "New tab", mac: "⌘T", linux: "Ctrl+T", windows: "Ctrl+T" },
      { name: "Next tab", mac: "⌃Tab", linux: "Ctrl+Tab", windows: "Ctrl+Tab" },
      { name: "Previous tab", mac: "⌃⇧Tab", linux: "Ctrl+Shift+Tab", windows: "Ctrl+Shift+Tab" },
      { name: "Reopen tab", mac: "⇧⌘T", linux: "Ctrl+Shift+T", windows: "Ctrl+Shift+T" },
      { name: "Address bar", mac: "⌘L", linux: "Ctrl+L", windows: "Ctrl+L" },
      { name: "Reload", mac: "⌘R", linux: "F5", windows: "F5" },
      { name: "Back", mac: "⌘←", linux: "Alt+←", windows: "Alt+←" },
      { name: "Forward", mac: "⌘→", linux: "Alt+→", windows: "Alt+→" },
      { name: "Zoom in", mac: "⌘=", linux: "Ctrl+=", windows: "Ctrl+=" },
      { name: "Zoom out", mac: "⌘-", linux: "Ctrl+-", windows: "Ctrl+-" },
      { name: "Actual size", mac: "⌘0", linux: "Ctrl+0", windows: "Ctrl+0" },
      { name: "App settings", mac: "⌘," },
    ],
  },
  {
    title: "Terminal",
    shortcuts: [
      { name: "Interrupt", mac: "⌃C", linux: "Ctrl+C", windows: "Ctrl+C" },
      { name: "End input", mac: "⌃D", linux: "Ctrl+D" },
      { name: "Suspend", mac: "⌃Z", linux: "Ctrl+Z" },
      { name: "Clear screen", mac: "⌃L", linux: "Ctrl+L", windows: "Ctrl+L" },
      { name: "Search history", mac: "⌃R", linux: "Ctrl+R", windows: "Ctrl+R" },
      { name: "Clear line", mac: "⌃U", linux: "Ctrl+U", windows: "Esc" },
      { name: "Line start", mac: "⌃A", linux: "Ctrl+A", windows: "Home" },
      { name: "Line end", mac: "⌃E", linux: "Ctrl+E", windows: "End" },
      { name: "Copy text", linux: "Ctrl+Shift+C", windows: "Ctrl+Shift+C" },
      { name: "Paste text", linux: "Ctrl+Shift+V", windows: "Ctrl+Shift+V" },
    ],
  },
  {
    // Those stay on that computer. "Add to Context" is for the chat.
    title: "Screenshots there",
    shortcuts: [
      { name: "Save screen", mac: "⇧⌘3", linux: "Shift+Print", windows: "Win+Print" },
      { name: "Save area", mac: "⇧⌘4" },
      { name: "Save window", mac: "⇧⌘4 Space", linux: "Alt+Print" },
      { name: "Copy screen", mac: "⌃⇧⌘3" },
      { name: "Copy area", mac: "⌃⇧⌘4" },
      { name: "Copy window", mac: "⌃⇧⌘4 Space", windows: "Alt+Print" },
      { name: "Screenshot", mac: "⇧⌘5", linux: "Print", windows: "Win+Shift+S" },
    ],
  },
  {
    title: "System",
    shortcuts: [
      { name: "Search", mac: "⌘Space", linux: "Super", windows: "Win+S" },
      { name: "All windows", mac: "⌃↑", windows: "Win+Tab" },
      { name: "App windows", mac: "⌃↓" },
      { name: "Space left", mac: "⌃←", windows: "Win+Ctrl+←" },
      { name: "Space right", mac: "⌃→", windows: "Win+Ctrl+→" },
      { name: "Show desktop", mac: "F11", linux: "Super+D", windows: "Win+D" },
      { name: "Emoji", mac: "⌃⌘Space", windows: "Win+." },
      { name: "Start menu", windows: "Win" },
      { name: "Files", windows: "Win+E" },
      { name: "System settings", windows: "Win+I" },
      { name: "Task manager", windows: "Ctrl+Shift+Esc" },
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
  /** What of it is seen, in px of the picture, and where on this screen. All of it, unless it was made larger. */
  seen: () => { part: Box; place: Box } | undefined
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
