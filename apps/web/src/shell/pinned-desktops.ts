import { useAtom } from "jotai"

import { savedAtom, strings } from "./use-saved"

/**
 * The computers whose screen has a row of its own in the list, by the key of their place, in the order they were pinned.
 * Kept on this device, as the order of the chats is.
 */
export const pinnedDesktopsAtom = savedAtom("pinned-desktops", strings, true)

/** To give a computer's screen a row in the list, or to take it out again. */
export function usePinnedDesktop(computerId: string) {
  const [all, setAll] = useAtom(pinnedDesktopsAtom)
  const isPinned = all.includes(computerId)
  return {
    isPinned,
    /** What `toggle` does. */
    label: isPinned ? "Unpin desktop" : "Pin desktop",
    toggle: () => setAll(isPinned ? all.filter((one) => one !== computerId) : [...all, computerId]),
  }
}
