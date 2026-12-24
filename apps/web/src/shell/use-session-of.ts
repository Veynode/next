import type { OverlayEntry } from "@veynode/navigation"
import { useState } from "react"

import { useAnySession, useNode, useNodes } from "../data/node"
import { newsOf } from "./reach"

/** Why a chat is in no list. Undefined while a computer that may have it did not answer yet. */
export function useWhyMissing(): string | undefined {
  const own = useNode()
  const { places } = useNodes()
  if (own.status !== "online") return newsOf({ reach: own.reach, view: own }, true)
  if (places.some(({ view, reach }) => view.status === "connecting" || reach === "lapse")) return undefined
  const away = places.filter(({ view }) => view.status !== "online").map(({ name }) => name)
  if (away.length === 0) return "This chat was removed"
  return `This chat was removed, or its computer is not connected (${away.join(", ")})`
}

/** The session an overlay is about, and what to say when there is none. */
export function useSessionOf({ param }: OverlayEntry) {
  const found = useAnySession(param ?? "")
  // A removed one is still named while the dialog leaves.
  const [session, setSession] = useState(found)
  if (found && found !== session) setSession(found)
  return { session, missing: useWhyMissing() ?? "Connecting" }
}
