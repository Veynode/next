import { atom, getDefaultStore } from "jotai"

import { KEPT_AS } from "../data/hosted"

type Preference =
  | "sidebar-width"
  | "sidebar-open"
  | "chat-order"
  | "closed-folders"
  | "unfolded-chats"
  | "bench-share"
  | "bench-open"
  | "bench-splits"
  | "bench-fronts"
  | "app-microphones"
  | "closed-apps"
  | "cleared-recent"
  | "theme"
  | "accent"
  | "script"
  | "notices"
  | "notices-offered"
  | "phone-offered"
  | "moved-seen"
  | "install-offered"
  | "desktop-sound"
  | "desktop-volume"
  | "desktop-speaker"
  | "desktop-microphone"
  | "desktop-shortcuts"
  | "desktop-zoom-hint"
  | "trackpad-found"
  | "unsaved-code"

/** Where a preference is in `localStorage`. */
export const savedKey = (preference: Preference) => KEPT_AS + preference

/**
 * A preference of this browser, such as the sidebar's width: an atom that is still there next time. `read` makes it of
 * what was saved, which may be anything: nothing yet, or what another version of Veynode has written.
 * `everywhere`: it follows what is chosen in another tab.
 *
 * Not jotai's `atomWithStorage`: that throws when storage is off or full, and then forgets what was chosen.
 */
export function savedAtom<T>(preference: Preference, read: (saved: unknown) => T, everywhere = false) {
  const key = savedKey(preference)
  const saved = () => {
    try {
      return read(JSON.parse(localStorage.getItem(key) ?? "null"))
    } catch {
      return read(null)
    }
  }
  const now = atom(saved())
  // As long as the page is there, not only while something shows it.
  if (everywhere && typeof window !== "undefined")
    window.addEventListener("storage", (event) => {
      if (event.key === null || event.key === key) getDefaultStore().set(now, saved())
    })
  return atom(
    (get) => get(now),
    (_get, set, next: T) => {
      set(now, next)
      try {
        localStorage.setItem(key, JSON.stringify(next))
      } catch {
        // Storage is off or full: it lasts as long as the page does.
      }
    },
  )
}

/** What was saved if it is of the same kind, and else this. */
export const orElse =
  <T extends number | boolean | string>(initial: T) =>
  (saved: unknown): T =>
    typeof saved === typeof initial ? (saved as T) : initial

/** The texts in what was saved, if that is a list. */
export const strings = (saved: unknown): string[] =>
  Array.isArray(saved) ? (saved as unknown[]).filter((one) => typeof one === "string") : []

/** What was saved if it is one of these, and else the first. */
export const oneOf =
  <T extends string>(options: readonly [T, ...T[]]) =>
  (saved: unknown): T =>
    options.find((option) => option === saved) ?? options[0]
