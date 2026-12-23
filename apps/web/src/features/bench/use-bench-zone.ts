import type { RefObject } from "react"

import { type Box, type Drop, isIn, useDropZone, within } from "./carry"
import { type Side, sideAt } from "./split"

/** To a pane, or to a new one on that side of it. */
export type PlaceInBench = { pane: number; side?: Side }

const halfOf = ({ left, top, width, height }: Box, side: Side): Box => {
  const across = side === "left" || side === "right"
  const half = { width: across ? width / 2 : width, height: across ? height : height / 2 }
  return {
    ...half,
    left: side === "right" ? left + half.width : left,
    top: side === "bottom" ? top + half.height : top,
  }
}

/** What becomes of one of its tabs over the bench: it splits a pane at its edge, and goes to another pane elsewhere. */
export function useBenchZone({
  sessionId,
  panes,
  sidesOf,
  onLand,
}: {
  sessionId: string
  /** The box of the panes, each of which is marked with `data-pane`. */
  panes: RefObject<HTMLElement | null>
  /** Where a pane can be split for this tab. */
  sidesOf: (tab: string, pane: number) => Side[]
  onLand: (tab: string, to: PlaceInBench) => void
}): void {
  useDropZone("bench", ({ sessionId: from, tab: { id } }, point) => {
    if (from !== sessionId) return undefined
    const over = [...(panes.current?.querySelectorAll<HTMLElement>("[data-pane]") ?? [])].find((one) =>
      isIn(point, one.getBoundingClientRect()),
    )
    if (!over) return undefined
    const pane = Number(over.dataset.pane)
    const drop = (to: PlaceInBench, box: Box): Drop => ({
      key: ["bench", pane, to.side].join(" "),
      look: "room",
      box: within(box),
      leaves: false,
      land: () => onLand(id, to),
    })
    const shown = over.querySelector("[data-content]")?.getBoundingClientRect()
    const side = shown && sideAt(point, shown, sidesOf(id, pane))
    if (shown && side) return drop({ pane, side }, halfOf(shown, side))
    return over.querySelector(`[data-tab="${CSS.escape(id)}"]`) ? null : drop({ pane }, over.getBoundingClientRect())
  })
}
