import { useStackState } from "@veynode/navigation/react"
import { Notice, SidebarFooter, toast } from "@veynode/ui"
import { useEffect } from "react"

import type { Place } from "../../data/nodes"
import { ConnectionLine } from "../../shell/ConnectionLine"
import { newsOf } from "../../shell/reach"

/**
 * No computer is connected. While that is tried again a toast says it on the first page, which is the list on a phone
 * and Overview on a wide screen, and else a line under the list. A toast would lie over the first rows for good, so that
 * nothing comes of it is always said by the line. `canTry`: no page beside the list has the button for that.
 */
export function LostNotice({ place, canTry }: { place: Place; canTry: boolean }) {
  const { stack } = useStackState()
  const news = newsOf(place, true)
  const isFirstPage = canTry ? stack.length === 1 : stack.at(-1)?.name === "/overview"
  const toasted = isFirstPage && place.reach === "reconnecting" ? news : undefined
  useEffect(() => (toasted === undefined ? undefined : toast.busy(toasted, { sticker: "laptop" })), [toasted])
  if (news === undefined || toasted !== undefined) return null
  // On a phone it lies over the rows, and needs a ground.
  if (canTry)
    return (
      <SidebarFooter className="flex-none px-2 pb-[calc(8px+var(--foot))]">
        {/* The line itself says it to screen readers. */}
        <Notice role={undefined} className="min-h-14 text-sm text-muted-foreground">
          <ConnectionLine place={place} isAll />
        </Notice>
      </SidebarFooter>
    )
  return (
    <SidebarFooter className="flex-none flex-row items-center gap-2 px-4 pb-[calc(12px+var(--foot))] text-sm text-muted-foreground group-data-[collapsible=icon]:hidden">
      <ConnectionLine place={place} isAll canTry={false} />
    </SidebarFooter>
  )
}
