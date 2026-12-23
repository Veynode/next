import { useSyncExternalStore } from "react"

const SHARP = "(min-resolution: 2dppx)"

/** On a sharp screen a picture is drawn at half its size, as most are of such a screen. */
const densityNow = () => (matchMedia(SHARP).matches ? 2 : 1)

function subscribe(changed: () => void): () => void {
  const sharp = matchMedia(SHARP)
  sharp.addEventListener("change", changed)
  return () => sharp.removeEventListener("change", changed)
}

export const useDensity = () => useSyncExternalStore(subscribe, densityNow, () => 1)
