import { Sticker } from "@veynode/ui"
import { useRef } from "react"

import { nodes } from "../../data/node"
import { NavRow } from "../../shell/NavRow"
import { tell } from "../../shell/tell"
import { canGo, isIn, useDropZone } from "./carry"
import { useGlobalCount, useGlobalHref } from "./use-global"

/** The row of the list that leads to the tabs that belong to no chat. A chat's tab can be dragged to it. */
export function GlobalRow() {
  const row = useRef<HTMLLIElement>(null)
  const count = useGlobalCount()
  useDropZone("global", (held, at) => {
    const box = row.current?.getBoundingClientRect()
    if (!box || !isIn(at, box)) return undefined
    const { node, view } = nodes.of(held.sessionId)
    const to = view.global?.session.id
    if (to === undefined || !canGo(held, to)) return null
    return {
      key: "global",
      look: "row",
      box,
      leaves: true,
      land: () => void node.sendTab(held.sessionId, held.tab.id, to).catch(tell),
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
