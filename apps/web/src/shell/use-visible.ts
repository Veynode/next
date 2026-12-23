import { useSyncExternalStore } from "react"

const onVisible = (tell: () => void) => {
  document.addEventListener("visibilitychange", tell)
  return () => document.removeEventListener("visibilitychange", tell)
}

/** Not while the browser shows another tab, or the phone another app. */
export const useIsVisible = () =>
  useSyncExternalStore(
    onVisible,
    () => !document.hidden,
    () => true,
  )
