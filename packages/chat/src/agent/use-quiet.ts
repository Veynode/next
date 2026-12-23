import { useEffect, useEffectEvent, useState } from "react"

/** What came last is left to be read for so long. */
const QUIET_MS = 1000

/**
 * Since when the agent has been quiet, once that is a while: then it thinks. `last` is what came last, another object
 * whenever there is more of it; `at` is when that was, undefined while something goes on.
 */
export function useQuiet(last: object, at: number | undefined): number | undefined {
  // One that was quiet already when it is opened says so at once.
  const [quiet, setQuiet] = useState(() =>
    at !== undefined && Date.now() - at >= QUIET_MS ? { last, since: at } : undefined,
  )
  const wait = useEffectEvent(() => {
    if (at === undefined || quiet?.last === last) return undefined
    return setTimeout(() => setQuiet({ last, since: at }), QUIET_MS)
  })
  const goesOn = at === undefined
  useEffect(() => {
    const timer = wait()
    return () => clearTimeout(timer)
  }, [last, goesOn])
  return goesOn || quiet?.last !== last ? undefined : quiet.since
}
