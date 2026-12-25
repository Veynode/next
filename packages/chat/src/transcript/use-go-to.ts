import { DRAWN_AHEAD, type VirtualListHandle } from "@veynode/virtual-list"
import { type RefObject, useEffect, useMemo } from "react"

/** Finds what is to be seen in a row that is drawn, such as a word. Undefined when it is not there, or not yet. */
export type PlaceInRow = (row: HTMLElement) => Range | undefined
/** Returns what ends it: nothing is brought into view any more, and a reader who is at the end follows it again. */
export type GoTo = (id: string, place?: PlaceInRow) => () => void

/** So long a row may take to come, and what is in it to be drawn. */
const LONGEST = 2000
/**
 * Once it is there it is looked at so often, and for so long: what is drawn a moment later, or rows that come before it,
 * may take it out of view again.
 */
const AGAIN = 100
const SETTLED = 600
/** Air above a row whose top is what is shown. */
const AIR = 16

/** From where to where a talk is seen, in the window: between what lies over its start and its end. */
export function uncovered(area: Element): { top: number; bottom: number } {
  const { top, bottom } = area.getBoundingClientRect()
  const { scrollPaddingTop, scrollPaddingBottom } = getComputedStyle(area)
  return {
    top: top + (Number.parseFloat(scrollPaddingTop) || 0),
    bottom: bottom - (Number.parseFloat(scrollPaddingBottom) || 0),
  }
}

const isScrolled = (value: string) => value === "auto" || value === "scroll"

/** Scrolls what the place is in within its row, such as a wide table. */
function showInBoxes(place: Range, row: Element) {
  for (let el = place.startContainer.parentElement; el && el !== row; el = el.parentElement) {
    const { overflowX, overflowY } = getComputedStyle(el)
    const box = el.getBoundingClientRect()
    const at = place.getBoundingClientRect()
    if (isScrolled(overflowX) && el.scrollWidth > el.clientWidth && (at.left < box.left || at.right > box.right))
      el.scrollLeft += at.left - box.left - el.clientWidth / 3
    if (isScrolled(overflowY) && el.scrollHeight > el.clientHeight && (at.top < box.top || at.bottom > box.bottom))
      el.scrollTop += at.top - box.top - el.clientHeight / 3
  }
}

/** Has a place seen that is in the page as a whole, in what scrolls it. What is in sight already does not move. */
export function bringPlace(area: Element, place: Range) {
  showInBoxes(place, area)
  const seen = uncovered(area)
  const { top, bottom } = place.getBoundingClientRect()
  if (top < seen.top || bottom > seen.bottom) area.scrollTop += top - seen.top - (seen.bottom - seen.top) / 3
}

type GoToOptions = {
  area: RefObject<HTMLElement | null>
  list: RefObject<VirtualListHandle | null>
  /** Where a row comes from far away. A line of a file is read with those before it. */
  align?: "start" | "center"
}

/**
 * Goes at once to a place in a row, however far away and however long that is. What is in sight already does not move.
 * What is found stays where it is, whatever is drawn around it, until the person does something in the talk.
 */
export function useGoTo({ area, list, align = "start" }: GoToOptions) {
  const going = useMemo(() => {
    let frame = 0
    let timer = 0
    let leave = () => {}
    const stop = () => {
      cancelAnimationFrame(frame)
      clearTimeout(timer)
      leave()
    }
    const go = (id: string, placeIn: PlaceInRow) => {
      stop()
      const view = area.current
      if (!view) return
      const acts = ["wheel", "touchmove", "pointerdown", "keydown"] as const
      for (const act of acts) view.addEventListener(act, stop, { passive: true, capture: true })
      leave = () => {
        for (const act of acts) view.removeEventListener(act, stop, { capture: true })
      }
      const bring = (el: Element, at: { top: number; bottom: number }, isRow: boolean) => {
        const seen = uncovered(view)
        // Of a row that is higher than the view its top is enough.
        if (at.top >= seen.top && (isRow ? at.top < seen.bottom - AIR : at.bottom <= seen.bottom)) return
        const to = seen.top + (isRow ? AIR : (seen.bottom - seen.top) / 3)
        const before = view.scrollTop
        list.current?.hold(el, at.top - to)
        // At an end of the talk it cannot go so far, and stays where it is then. A reader who was there goes on with it.
        list.current?.hold(view.scrollTop === before ? null : el)
      }
      let until = performance.now() + LONGEST
      let isThere = false
      let askedAt = Number.NEGATIVE_INFINITY
      let isAtRow = false
      const look = () => {
        // Not the one that the list may draw out of sight, to know how high it is.
        const row = view.querySelector<HTMLElement>(`[data-row="${CSS.escape(id)}"]:not(${DRAWN_AHEAD})`)
        const place = row ? placeIn(row) : undefined
        const el = place?.startContainer.parentElement
        if (row && place && el) {
          showInBoxes(place, row)
          bring(el, place.getBoundingClientRect(), false)
          if (!isThere) until = performance.now() + SETTLED
          isThere = true
          if (performance.now() < until) timer = window.setTimeout(look, AGAIN)
          else stop()
          return
        }
        if (row) {
          if (!isAtRow) bring(row, row.getBoundingClientRect(), true)
        } else if (performance.now() - askedAt > AGAIN) {
          list.current?.scrollTo(id, { align })
          askedAt = performance.now()
        }
        isAtRow = row !== null
        if (performance.now() > until) stop()
        else if (isAtRow) timer = window.setTimeout(look, AGAIN)
        else frame = requestAnimationFrame(look)
      }
      look()
    }
    const leaveOff = () => {
      stop()
      list.current?.hold(null)
    }
    return { go, stop, leaveOff }
  }, [area, list, align])
  useEffect(() => going.stop, [going])
  return going
}
