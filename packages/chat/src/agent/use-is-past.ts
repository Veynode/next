import { useSyncExternalStore } from "react"

/** A timer stands still while the computer or the phone sleeps, so none is as long as the whole wait. */
const LOOK_MS = 60_000

/** Whether that moment has come. It says so when it does, and at once when the person comes back to the page after it. */
export function useIsPast(at: number | undefined): boolean {
  const isPast = () => at !== undefined && Date.now() >= at
  const listen = (tell: () => void) => {
    if (at === undefined || isPast()) return () => {}
    let timer: ReturnType<typeof setTimeout>
    const look = () => {
      clearTimeout(timer)
      if (isPast()) tell()
      else timer = setTimeout(look, Math.min(at - Date.now(), LOOK_MS))
    }
    look()
    document.addEventListener("visibilitychange", look)
    return () => {
      clearTimeout(timer)
      document.removeEventListener("visibilitychange", look)
    }
  }
  return useSyncExternalStore(listen, isPast, () => false)
}
