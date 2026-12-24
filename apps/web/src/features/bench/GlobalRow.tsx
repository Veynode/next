import { Sticker } from "@veynode/ui"
import { useRef } from "react"

import { NavRow } from "../../shell/NavRow"
import { tell } from "../../shell/tell"
import { isIn, useDropZone } from "./carry"
import { canTake, globalOf, sendTab } from "./send-tab"
import { useGlobalCount, useGlobalHref } from "./use-global"

/** The row of the list that leads to the tabs that belong to no chat. A chat's tab can be dragged to it. */
export function GlobalRow() {
  const row = useRef<HTMLLIElement>(null)
  const count = useGlobalCount()
  useDropZone("global", (held, at) => {
    const box = row.current?.getBoundingClientRect()
    if (!box || !isIn(at, box)) return undefined
    const { sessionId, tab } = held
    const to = globalOf(sessionId, tab)
    if (to === undefined || !canTake(sessionId, tab, to)) return null
    return {
      key: "global",
      look: "row",
      box,
      leaves: true,
      land: () => void sendTab(sessionId, tab, to).catch(tell),
    }
  })
  return (
    <NavRow
      ref={row}
      page="/tabs"
      to={useGlobalHref()()}
      icon={<Sticker kind="tabs" size={24} />}
      label="Tabs"
      count={count}
    />
  )
}
