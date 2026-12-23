import { nextTab } from "./next-tab"

export type Side = "left" | "right" | "top" | "bottom"

/** A part of the bench with a strip of its own. */
export type Pane = { id: number; tabs: readonly string[]; front: string | undefined }
/** Two parts side by side or one above the other. The first is the left one, or the upper. */
export type Split = {
  across: boolean
  /** The first one's part of the room. */
  share: number
  parts: readonly [Layout, Layout]
}
export type Layout = Pane | Split
/** Which part of a split, and which of that, and so on. */
export type Path = readonly (0 | 1)[]

/** How a session's bench is laid out on this device. The tabs themselves, and their order, are the node's. */
export type Arrangement = {
  layout: Layout
  /** The pane that was used last. What is opened comes there. */
  used: number
}

/** More would be too small to work in. */
export const MOST_PANES = 4

export const isSplit = (layout: Layout): layout is Split => "parts" in layout
export const panesOf = (layout: Layout): Pane[] => (isSplit(layout) ? layout.parts.flatMap(panesOf) : [layout])
export const paneWith = ({ layout }: Arrangement, tab: string) => panesOf(layout).find(({ tabs }) => tabs.includes(tab))

/** How many panes stand side by side where most do, or one above the other. */
export const countOf = (layout: Layout, across: boolean): number => {
  if (!isSplit(layout)) return 1
  const [first, second] = [countOf(layout.parts[0], across), countOf(layout.parts[1], across)]
  return layout.across === across ? first + second : Math.max(first, second)
}

/** The same with every split one above the other: for a sheet that has no room for them side by side. */
export const stacked = (layout: Layout): Layout =>
  isSplit(layout) ? { ...layout, across: false, parts: [stacked(layout.parts[0]), stacked(layout.parts[1])] } : layout

/** Each pane as `change` makes it. One that it takes away leaves its room to the other part. */
function eachPane(layout: Layout, change: (pane: Pane) => Layout | undefined): Layout | undefined {
  if (!isSplit(layout)) return change(layout)
  const [first, second] = [eachPane(layout.parts[0], change), eachPane(layout.parts[1], change)]
  return first && second ? { ...layout, parts: [first, second] } : (first ?? second)
}

/**
 * The bench with the tabs there are now, of which the address names one. A new tab is in the pane that was used last,
 * and a pane without tabs goes, unless it is the only one.
 */
export function arrange(kept: Arrangement | undefined, ids: readonly string[], named: string | undefined): Arrangement {
  const whole = { id: 0, tabs: ids, front: undefined }
  const { layout, used } = kept ?? { layout: whole, used: 0 }
  const known = new Set(panesOf(layout).flatMap(({ tabs }) => tabs))
  const last = panesOf(layout).find(({ id }) => id === used) ?? panesOf(layout)[0]
  const next =
    eachPane(layout, (pane) => {
      const tabs = ids.filter((id) => pane.tabs.includes(id) || (pane === last && !known.has(id)))
      const front = [named, pane.front].find((id) => id !== undefined && tabs.includes(id)) ?? tabs[0]
      return tabs.length > 0 ? { ...pane, tabs, front } : undefined
    }) ?? whole
  const panes = panesOf(next)
  const now =
    panes.find(({ tabs }) => named !== undefined && tabs.includes(named)) ?? panes.find(({ id }) => id === used)
  return { layout: next, used: (now ?? panes[0]!).id }
}

const without = (pane: Pane, tab: string): Pane => ({
  ...pane,
  tabs: pane.tabs.filter((id) => id !== tab),
  front: nextTab(pane.tabs, pane.front, [tab]),
})

/** The tab gets a new pane on that side of the one with the id `beside`. `blank`: what stays there if it was all. */
export function splitOff(
  { layout, used }: Arrangement,
  tab: string,
  beside: number,
  side: Side,
  blank?: string,
): Arrangement {
  const id = Math.max(...panesOf(layout).map((pane) => pane.id)) + 1
  const own: Pane = { id, tabs: [tab], front: tab }
  const next = eachPane(layout, (pane) => {
    const left = without(pane, tab)
    const rest =
      pane.id === beside && blank !== undefined ? { ...left, tabs: [...left.tabs, blank], front: blank } : left
    if (pane.id !== beside) return rest.tabs.length > 0 ? rest : undefined
    if (rest.tabs.length === 0) return pane
    const isFirst = side === "left" || side === "top"
    return { across: side === "left" || side === "right", share: 0.5, parts: isFirst ? [own, rest] : [rest, own] }
  })
  if (!next || !panesOf(next).includes(own)) return { layout, used }
  return { layout: next, used: id }
}

/** The tab goes to the end of another pane, and is in front there. */
export function moveOver({ layout }: Arrangement, tab: string, to: number): Arrangement {
  const next = eachPane(layout, (pane) => {
    const { tabs, front } = without(pane, tab)
    if (pane.id === to) return { ...pane, tabs: [...tabs, tab], front: tab }
    return tabs.length > 0 ? { ...pane, tabs, front } : undefined
  })
  return { layout: next ?? layout, used: to }
}

/** What is in front in each pane once these close. */
export const afterClosing = ({ layout, used }: Arrangement, closing: readonly string[]): Arrangement => ({
  layout: eachPane(layout, (pane) => ({ ...pane, front: nextTab(pane.tabs, pane.front, closing) })) ?? layout,
  used,
})

/** The split at `path` with another share. */
export function resize(layout: Layout, path: Path, share: number): Layout {
  if (!isSplit(layout)) return layout
  const [at, ...rest] = path
  if (at === undefined) return { ...layout, share }
  const [first, second] = layout.parts
  return { ...layout, parts: at === 0 ? [resize(first, rest, share), second] : [first, resize(second, rest, share)] }
}

type Box = { left: number; top: number; width: number; height: number }

/** The edge a tab is held at, over what a pane shows. In the middle there is none. */
export function sideAt(point: { x: number; y: number }, box: Box, sides: readonly Side[]): Side | undefined {
  const x = (point.x - box.left) / box.width
  const y = (point.y - box.top) / box.height
  if (Math.min(x, y, 1 - x, 1 - y) < 0) return undefined
  const from = { left: x, right: 1 - x, top: y, bottom: 1 - y }
  const nearest = sides.toSorted((a, b) => from[a] - from[b])[0]
  return nearest && from[nearest] < 1 / 3 ? nearest : undefined
}

function readLayout(value: unknown): Layout | undefined {
  const { parts, across, share, id, tabs, front } = (value ?? {}) as Partial<Record<keyof Split | keyof Pane, unknown>>
  if (Array.isArray(parts)) {
    const [first, second] = [readLayout(parts[0]), readLayout(parts[1])]
    if (!first || !second || typeof share !== "number") return undefined
    return { across: across === true, share, parts: [first, second] }
  }
  if (typeof id !== "number" || !Array.isArray(tabs) || !tabs.every((tab) => typeof tab === "string")) return undefined
  return { id, tabs, front: typeof front === "string" ? front : undefined }
}

/** What was saved, if it is one. */
export function readArrangement(value: unknown): Arrangement | undefined {
  const { layout, used } = (value ?? {}) as Partial<Record<keyof Arrangement, unknown>>
  const read = readLayout(layout)
  return read && typeof used === "number" ? { layout: read, used } : undefined
}
