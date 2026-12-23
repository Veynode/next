import { useEffect, useState } from "react"

/** Of Chrome. With it the keys that are the browser's own, such as Escape, go to the page. */
type Keyboard = { lock?: () => Promise<void>; unlock?: () => void }
const keyboard = () => (navigator as { keyboard?: Keyboard }).keyboard

/**
 * Nothing but this on the page, and nothing but the page on the screen, where the browser allows that. `can`: whether
 * there is something to show and a button to leave it.
 */
export function useFullScreen(can: boolean): { on: boolean; toggle: () => void } {
  const [on, setOn] = useState(false)
  if (on && !can) setOn(false)
  useEffect(() => {
    if (!on) return
    // The person can also leave it with Escape.
    const changed = () => {
      if (!document.fullscreenElement) setOn(false)
    }
    document.addEventListener("fullscreenchange", changed)
    return () => {
      document.removeEventListener("fullscreenchange", changed)
      keyboard()?.unlock?.()
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {})
    }
  }, [on])
  const toggle = () => {
    setOn(!on)
    if (on || !document.fullscreenEnabled) return
    // The whole page and not only the picture: what floats over it, such as a menu, is not inside of that.
    document.documentElement.requestFullscreen({ navigationUI: "hide" }).then(
      () =>
        keyboard()
          ?.lock?.()
          .catch(() => {}),
      () => {},
    )
  }
  return { on, toggle }
}
