import { type BenchTab, canMove } from "@veynode/protocol"
import { atom, getDefaultStore } from "jotai"
import { useEffect, useLayoutEffect, useRef } from "react"

import { nodes } from "../../data/node"
import { connected } from "../../shell/connected"

export type Point = { x: number; y: number }
export type Box = { left: number; top: number; width: number; height: number }

/** A tab that the person drags, and the session it is of: Global's for one that is there. */
export type Held = { sessionId: string; tab: BenchTab }
/** What becomes of a tab that is let go now. */
export type Drop = {
  /** Another one: something else becomes of it. */
  key: string
  /** The room it gets, or the row of the list that takes it. */
  look: "room" | "row"
  /** In the window. */
  box: Box
  /** Its own session goes on without it. */
  leaves: boolean
  land: () => void
}
/** Undefined: the point is not in this part of the window. Null: it is, and nothing comes of the tab there. */
type Zone = (held: Held, at: Point) => Drop | null | undefined

/** The parts of the window that take a tab. */
const PARTS = ["bench", "chat row", "global"] as const
const zones = new Map<(typeof PARTS)[number], { readonly current: Zone }>()

/** Has this part of the window take tabs, from wherever they come. */
export function useDropZone(part: (typeof PARTS)[number], zone: Zone): void {
  const now = useRef(zone)
  useLayoutEffect(() => {
    now.current = zone
  })
  useEffect(() => {
    zones.set(part, now)
    return () => {
      if (zones.get(part) === now) zones.delete(part)
    }
  }, [part])
}

export type Carried =
  | { held: Held; drop: Drop | undefined; isLanding?: false }
  | { held: Held; drop: Drop; isLanding: true }
/** The tab that is held outside its strip or its row. `CarriedTab` draws it. */
export const carriedAtom = atom<Carried | undefined>(undefined)
const store = getDefaultStore()

const at: Point = { x: 0, y: 0 }
let ghost: HTMLElement | null = null
/** The picture of the tab under the pointer, which follows without anything being drawn again. */
export function setGhost(element: HTMLElement | null): void {
  ghost = element
  follow()
}
const follow = () => {
  if (ghost) ghost.style.transform = `translate(${at.x}px, ${at.y}px) translate(-50%, -50%)`
}

const dropOf = (held: Held): Drop | undefined => {
  for (const part of PARTS) {
    const drop = zones.get(part)?.current(held, at)
    if (drop !== undefined) return drop ?? undefined
  }
  return undefined
}

/** It is held here now. */
export function carry(held: Held, { x, y }: Point): void {
  Object.assign(at, { x, y })
  follow()
  const last = store.get(carriedAtom)
  const drop = dropOf(held)
  const isSame = last?.held.tab.id === held.tab.id && last.drop?.key === drop?.key && !last.isLanding
  if (!isSame) store.set(carriedAtom, { held, drop })
}

/** It is held no more, and nothing comes of it. */
export const putBack = (): void => store.set(carriedAtom, undefined)

/** It is let go. `leave`: what its session does before it goes. False: there is no place for it here. */
export function land(leave?: () => void): boolean {
  const { held } = store.get(carriedAtom) ?? {}
  // As the window is now.
  const drop = held && dropOf(held)
  if (!drop || !connected(nodes.of(held.sessionId).node)) {
    putBack()
    return false
  }
  if (drop.leaves) leave?.()
  drop.land()
  store.set(carriedAtom, { held, drop, isLanding: true })
  return true
}

/** Whether a tab can go to that session. Not to one on another computer: what runs in it runs there. */
export function canGo({ sessionId, tab }: Held, to: string): boolean {
  const { node, view } = nodes.of(sessionId)
  // An older Veynode takes no tab anywhere.
  return canMove(tab) && sessionId !== to && view.global !== undefined && nodes.of(to).node === node
}

export const isIn = ({ x, y }: Point, { left, top, width, height }: Box): boolean =>
  x >= left && x <= left + width && y >= top && y <= top + height

/** How far the picture of a room stands clear of its edges, in px. */
const GAP = 8
export const within = ({ left, top, width, height }: Box): Box => ({
  left: left + GAP,
  top: top + GAP,
  width: width - 2 * GAP,
  height: height - 2 * GAP,
})
