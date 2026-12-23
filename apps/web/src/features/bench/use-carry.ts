import { type RefObject, useRef, useState } from "react"

import type { Side } from "./split"
import { sideAt } from "./split"

type Point = { x: number; y: number }
type Box = { left: number; top: number; width: number; height: number }
/** To a pane, or to a new one on that side of it. */
type Place = { pane: number; side?: Side }
/** Where a tab goes when it is let go now, and the room it gets there. */
type Target = { to: Place; box: Box }
type Carried = { id: string; target: Target | undefined }

/** How far the picture of the room stands clear of its edges, in px. */
const GAP = 8

const isIn = ({ x, y }: Point, { left, top, width, height }: Box) =>
  x >= left && x <= left + width && y >= top && y <= top + height

const halfOf = ({ left, top, width, height }: Box, side: Side): Box => {
  const across = side === "left" || side === "right"
  const half = { width: across ? width / 2 : width, height: across ? height : height / 2 }
  return {
    ...half,
    left: side === "right" ? left + half.width : left,
    top: side === "bottom" ? top + half.height : top,
  }
}

/** A tab on its way out of its strip: at the edge of a pane it splits that, elsewhere it goes to it. */
export function useCarry({
  panes,
  sidesOf,
  onLand,
}: {
  /** The box of the panes, each of which is marked with `data-pane`. */
  panes: RefObject<HTMLElement | null>
  /** Where a pane can be split for this tab. */
  sidesOf: (tab: string, pane: number) => Side[]
  onLand: (tab: string, to: Place) => void
}) {
  const [carried, setCarried] = useState<Carried>()
  const now = useRef<Carried>(undefined)
  /** The picture of the tab under the pointer, which follows without drawing the bench again. */
  const ghost = useRef<HTMLDivElement>(null)
  const at = useRef<Point>({ x: 0, y: 0 })

  const targetAt = (id: string, point: Point): Target | undefined => {
    const around = panes.current?.getBoundingClientRect()
    const over = [...(panes.current?.querySelectorAll<HTMLElement>("[data-pane]") ?? [])].find((one) =>
      isIn(point, one.getBoundingClientRect()),
    )
    if (!around || !over) return undefined
    const within = ({ left, top, width, height }: Box): Box => ({
      left: left - around.left + GAP,
      top: top - around.top + GAP,
      width: width - 2 * GAP,
      height: height - 2 * GAP,
    })
    const pane = Number(over.dataset.pane)
    const shown = over.querySelector("[data-content]")?.getBoundingClientRect()
    const side = shown && sideAt(point, shown, sidesOf(id, pane))
    if (shown && side) return { to: { pane, side }, box: within(halfOf(shown, side)) }
    if (over.querySelector(`[data-tab="${CSS.escape(id)}"]`)) return undefined
    return { to: { pane }, box: within(over.getBoundingClientRect()) }
  }
  const place = () => {
    const around = panes.current?.getBoundingClientRect()
    if (!ghost.current || !around) return
    const { x, y } = at.current
    ghost.current.style.transform = `translate(${x - around.left}px, ${y - around.top}px) translate(-50%, -50%)`
  }
  const show = (next: Carried | undefined) => {
    const { current } = now
    now.current = next
    if (current?.id !== next?.id || !isSame(current?.target?.to, next?.target?.to)) setCarried(next)
  }

  return {
    carried,
    ghost: (element: HTMLDivElement | null) => {
      ghost.current = element
      place()
    },
    carry: (id: string, point: Point | undefined) => {
      if (point) at.current = point
      place()
      show(point && { id, target: targetAt(id, point) })
    },
    land: (): boolean => {
      const { current } = now
      show(undefined)
      if (!current?.target) return false
      onLand(current.id, current.target.to)
      return true
    },
  }
}

const isSame = (one: Place | undefined, other: Place | undefined) =>
  one?.pane === other?.pane && one?.side === other?.side
