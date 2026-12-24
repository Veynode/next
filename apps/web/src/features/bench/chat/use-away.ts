import { useEffect, useState } from "react"

import { type NodeStore, usePlace } from "../../../data/node"
import { useIsVisible } from "../../../shell/use-visible"

/** A shorter break is not spoken of: a phone has one each time the person comes back to the page. */
const BREAK_MS = 2000

/** The computers that have been away for longer than that, until they are back. */
const gone = new WeakSet<NodeStore>()

function isGone(node: NodeStore): void {
  if (gone.has(node)) return
  gone.add(node)
  // Also when no chat of it is open by then: the next break is a new one.
  const leave = node.subscribe(() => {
    if (node.view().status !== "online") return
    gone.delete(node)
    leave()
  })
}

/** Whether the computer of a chat is away, so that nobody knows what goes on in it. */
export function useIsAway(sessionId: string): boolean {
  const { node, view } = usePlace(sessionId)
  const online = view.status === "online"
  const visible = useIsVisible()
  // A chat that is opened later says so at once. One that a notification leads to may be there before the connection.
  const [away, setAway] = useState(() => gone.has(node))
  if (online && away) setAway(false)
  useEffect(() => {
    if (online || !visible) return
    const timer = setTimeout(() => {
      isGone(node)
      setAway(true)
    }, BREAK_MS)
    return () => clearTimeout(timer)
  }, [node, online, visible])
  return away && !online
}
