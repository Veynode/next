import { useEffect, useState } from "react"

import { usePlace } from "../../../data/node"
import { useIsVisible } from "../../../shell/use-visible"

/** A shorter break is not spoken of: a phone has one each time the person comes back to the page. */
const BREAK_MS = 2000

/** Whether the computer of a chat is away, so that nobody knows what goes on in it. */
export function useIsAway(sessionId: string): boolean {
  const { status } = usePlace(sessionId).view
  const online = status === "online"
  const visible = useIsVisible()
  // What is opened meanwhile says so at once.
  const [away, setAway] = useState(status === "offline" || status === "locked")
  if (online && away) setAway(false)
  useEffect(() => {
    if (online || !visible) return
    const timer = setTimeout(() => setAway(true), BREAK_MS)
    return () => clearTimeout(timer)
  }, [online, visible])
  return away && !online
}
