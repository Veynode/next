import { useEffect, useState } from "react"

/** How often a page is drawn: at 120 or near it, at the usual 60, or slower, which says nothing of the settings. */
export type FrameRate = "smooth" | "usual" | "slow"

/** The dialog moves in first, and drops frames of its own then. */
const SETTLES = 500
const MEASURED = 600

/**
 * By the middle one of the times between frames, in ms, so that a few dropped ones do not count. Safari rounds them to
 * whole ms: 120 frames a second are 8 and 9 there, and 60 are 16 and 17.
 */
export function frameRateOf(times: number[]): FrameRate | undefined {
  const gaps = times.slice(1).map((time, n) => time - (times[n] ?? time))
  const middle = gaps.sort((a, b) => a - b)[Math.floor(gaps.length / 2)]
  if (middle === undefined) return undefined
  return middle < 13 ? "smooth" : middle < 20 ? "usual" : "slow"
}

/** Measured once, for about a second, and `undefined` until then. */
export function useFrameRate(): FrameRate | undefined {
  const [rate, setRate] = useState<FrameRate>()
  useEffect(() => {
    const times: number[] = []
    let begun: number | undefined
    let frame = requestAnimationFrame(function next(now) {
      begun ??= now
      if (now - begun >= SETTLES) times.push(now)
      if (now - begun >= SETTLES + MEASURED && times.length > 2) setRate(frameRateOf(times))
      else frame = requestAnimationFrame(next)
    })
    return () => cancelAnimationFrame(frame)
  }, [])
  return rate
}
