import { FINDS_IN_CHAT, type Session } from "@veynode/protocol"
import { atom, getDefaultStore } from "jotai"
import { flushSync } from "react-dom"

import { nodes, usePlace } from "../../../data/node"
import type { Place } from "../../../data/nodes"
import { goToEntry } from "./go-to-entry"

/** What the bar over a chat was opened with. */
export type Finding = {
  /** Another one for each time it is opened with words of its own. */
  id: number
  text: string
  /** The entry of the message it is to begin with. Without it that goes by what the reader sees. */
  seq?: number | undefined
  /** The field takes the keys, each time this is another number. */
  asked?: number | undefined
  /** What the bar has come to. It goes on from there when the page is drawn anew, as when a phone is turned. */
  left?: { text: string; seq: number | undefined }
}

/** Nothing that is drawn waits for it. */
export const leaveAt = (finding: Finding, left: Finding["left"]) => void Object.assign(finding, { left })

/** The chats that have the bar open. */
export const findingAtom = atom<ReadonlyMap<string, Finding>>(new Map())

let count = 0
function change(sessionId: string, to: (now: Finding | undefined) => Finding | undefined) {
  getDefaultStore().set(findingAtom, (before) => {
    const all = new Map(before)
    const next = to(before.get(sessionId))
    if (next) all.set(sessionId, next)
    else all.delete(sessionId)
    return all
  })
}

/** Opens the bar, or gives it the keys again. */
export const openFind = (sessionId: string) =>
  change(sessionId, (now) => ({ ...(now ?? { id: ++count, text: "" }), asked: ++count }))

export const closeFind = (sessionId: string) => change(sessionId, () => undefined)

/** Closes it where the composer is needed: that is back once this returns, and can be given the focus in the same press. */
export function backToComposer(sessionId: string) {
  if (getDefaultStore().get(findingAtom).has(sessionId)) flushSync(() => closeFind(sessionId))
}

const finds = ({ view }: Place, session: Session | undefined) =>
  session?.agent !== undefined && view.status === "online" && view.protocol >= FINDS_IN_CHAT

/** Whether its computer can look through this chat. */
export const useCanFind = (session: Session | undefined): boolean => finds(usePlace(session?.id ?? ""), session)

/** Has the page of a chat open at a message that was found with these words, and looks for them there. `takesKeys`: in the bar. */
export function findAt(session: Session, text: string, seq: number, takesKeys: boolean) {
  const { id: sessionId } = session
  const place = nodes.of(sessionId)
  const can = finds(place, session)
  if (can) change(sessionId, () => ({ id: ++count, text, seq, asked: takesKeys ? ++count : undefined }))
  // In a chat that is open the bar goes there.
  if (!can || !place.node.isOpen(sessionId)) void goToEntry(sessionId, seq)
}
