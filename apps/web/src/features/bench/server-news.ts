import { serverOfKey } from "@veynode/protocol"

import { usePlace, usePlaceAt } from "../../data/node"
import { isGone, tooOld } from "../../data/nodes"

/** Why an App whose server is on another computer has nobody to ask now: in a sentence, and in a few words. */
export function useServerNews(sessionId: string, server: string): { all: string; short: string } | undefined {
  const { of } = serverOfKey(server)
  const place = usePlace(sessionId)
  const its = usePlaceAt(of)
  // While the chat's own computer cannot be reached, nobody knows more, and the page says so elsewhere.
  if (of === undefined || place.reach !== "there" || place.view.status !== "online") return undefined
  if (!its)
    return {
      all: "Its computer left your account, or signed in anew. Open this App again from a new tab",
      short: "computer is gone",
    }
  // One of another version than this page may still speak with the computer of the chat, which is what counts.
  if (!isGone(its) || tooOld(its.view) !== undefined) return undefined
  return { all: `${its.name} is not connected now, so this App cannot get anything new`, short: "not connected" }
}
