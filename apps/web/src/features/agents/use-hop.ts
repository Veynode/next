import { hop } from "@veynode/ui"
import { useEffect, useRef } from "react"

/**
 * For the icon of a row, which hops when one more of its chats begins to wait for the person. `waiting`: how many do,
 * or undefined while the row does not tell. What waited already when it began to tell is no news.
 */
export function useHop(waiting: number | undefined) {
  const icon = useRef<HTMLSpanElement>(null)
  const last = useRef(waiting)
  useEffect(() => {
    const before = last.current
    last.current = waiting
    if (icon.current && before !== undefined && waiting !== undefined && waiting > before) hop(icon.current)
  }, [waiting])
  return icon
}
