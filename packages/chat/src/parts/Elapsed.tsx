import { TraceDescription } from "@veynode/ui"
import { useEffect, useState } from "react"

/** What is over sooner needs no number. */
const LONG = 5

/** "12s", "1m 04s". */
export const spent = (seconds: number) =>
  seconds < 60 ? `${seconds}s` : `${Math.floor(seconds / 60)}m ${String(seconds % 60).padStart(2, "0")}s`

/** How long something goes on already, once that is long. */
export function Elapsed({ since }: { since: number }) {
  const [seconds, setSeconds] = useState(0)
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>
    const count = () => {
      const gone = Date.now() - since
      setSeconds(Math.floor(gone / 1000))
      timer = setTimeout(count, 1000 - (gone % 1000))
    }
    count()
    return () => clearTimeout(timer)
  }, [since])
  // Screen readers would hear another name of the line each second.
  return seconds < LONG ? null : <TraceDescription aria-hidden>{spent(seconds)}</TraceDescription>
}
