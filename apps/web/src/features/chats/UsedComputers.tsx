import { useMode } from "@veynode/navigation/react"
import { SidebarFooter } from "@veynode/ui"
import { useAtomValue } from "jotai"

import { useNodes } from "../../data/node"
import { placeKey } from "../../data/nodes"
import { computerUsers } from "../../shell/computer-use"
import { ComputerUseNotice } from "../../shell/ComputerUseNotice"
import { keyOf } from "../agents/folders"
import { closedAtom } from "../agents/order"
import { useOpenSession } from "../agents/session-link"
import { isArchived } from "../agents/use-archive"

/**
 * The computers that agents use, under the list. The row of a chat says it itself, and its composer has what ends it: here is only what is on no row, such
 * as that of a folded folder, for there has to be a way to end it.
 */
export function UsedComputers() {
  const { places } = useNodes()
  const phone = useMode() === "stack"
  const open = useOpenSession()
  const closed = useAtomValue(closedAtom)
  const hasRow = (sessionId: string) =>
    places.some((place) => {
      const chat = place.view.sessions.find(({ id }) => id === sessionId)
      // On a phone the button of a chat that asks is in that place.
      return chat && !isArchived(chat) && !closed.includes(keyOf(place, chat)) && !(phone && chat.status === "waiting")
    })
  const used = places.flatMap((place) =>
    computerUsers(place)
      // That chat's own page says it, when it is beside the list.
      .filter(({ sessionId }) => (phone || sessionId !== open) && !hasRow(sessionId))
      .map(({ sessionId }) => ({ place, sessionId })),
  )
  if (used.length === 0) return null
  return (
    <SidebarFooter className="flex-none px-2 pb-[calc(8px+var(--foot))] group-data-[collapsible=icon]:hidden">
      {used.map(({ place, sessionId }) => (
        <ComputerUseNotice key={`${placeKey(place)} ${sessionId}`} place={place} sessionId={sessionId} />
      ))}
    </SidebarFooter>
  )
}
