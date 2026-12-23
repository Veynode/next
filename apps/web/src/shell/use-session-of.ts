import type { OverlayEntry } from "@veynode/navigation"
import { useState } from "react"

import { useNode, useNodes } from "../data/node"

/** Why a chat is in no list. Undefined while a computer that may have it did not answer yet. */
export function useWhyMissing(): string | undefined {
  const { status } = useNode()
  const { places } = useNodes()
  if (status !== "online") return "Not connected"
  if (places.some(({ view }) => view.status === "connecting")) return undefined
  const away = places.filter(({ view }) => view.status !== "online").map(({ name }) => name)
  if (away.length === 0) return "This chat was removed"
  return `This chat was removed, or its computer is not connected (${away.join(", ")})`
}

/** The session an overlay is about, and what to say when there is none. */
export function useSessionOf({ param }: OverlayEntry) {
  const { sessions } = useNodes()
  const found = sessions.find(({ id }) => id === param)
  // A removed one is still named while the dialog leaves.
  const [session, setSession] = useState(found)
  if (found && found !== session) setSession(found)
  return { session, missing: useWhyMissing() ?? "Connecting" }
}
