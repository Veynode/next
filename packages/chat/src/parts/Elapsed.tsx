import { TraceDescription } from "@veynode/ui"
import { useEffect, useState } from "react"

/** What is over sooner needs no number. */
const LONG = 5

/** "12s", "1m 04s". */
export const spent = (seconds: number) =>
  seconds < 60 ? `${seconds}s` : `${Math.floor(seconds / 60)}m ${String(seconds % 60).padStart(2, "0")}s`

/** How long it goes on already. Undefined for what does not. */
export function useSeconds(since: number): number
export function useSeconds(since: number | undefined): number | undefined
export function useSeconds(since: number | undefined): number | undefined {
  const [seconds, setSeconds] = useState(0)
  useEffect(() => {
    if (since === undefined) return
    let timer: ReturnType<typeof setTimeout>
    const count = () => {
      const gone = Date.now() - since
      // The clock of its computer may be ahead.
      setSeconds(Math.max(0, Math.floor(gone / 1000)))
      timer = setTimeout(count, 1000 - (gone % 1000))
    }
    count()
    return () => clearTimeout(timer)
  }, [since])
  return since === undefined ? undefined : seconds
}

/** How long something goes on already, once that is long. */
export function Elapsed({ since }: { since: number }) {
  const seconds = useSeconds(since)
  // Screen readers would hear another name of the line each second.
  return seconds < LONG ? null : <TraceDescription aria-hidden>{spent(seconds)}</TraceDescription>
}
