import type { VirtualListHandle } from "@veynode/virtual-list"
import { type MouseEvent, type RefObject, type TransitionEvent, useEffect, useRef } from "react"

/** What opens or closes a panel under it. Not what opens a menu. */
const LINE = "[aria-expanded]:not([aria-haspopup])"
/** What the line is in, when it is not itself beside its panel: that is what grows, and not this. */
const ROW = "[data-fold-row]"
const AIR = 12
/** Less than this below the panel is only the list's own end: a line, which may say that the agent thinks. */
const TAIL = 80
/** A panel is open after this, also when it says nothing of it. */
const LONGEST = 600

type Refs = {
  list: RefObject<VirtualListHandle | null>
  /** What is before the first row and after the last one: as high as what covers the view there. */
  start: RefObject<HTMLElement | null>
  end: RefObject<HTMLElement | null>
  /** Stops what moves the list, and returns how much lower it was drawn than it is then. */
  stopGlide: () => number
}

/**
 * For the scroll area: a line that is clicked stays under the pointer while its panel opens. Left to itself, a
 * list at its end follows whatever grows, and carries the line away.
 *
 * Only a panel that would run on under the composer moves the list, by as much as it lacks, and never so far
 * that its own line goes. The list follows its end again if it is there when the panel is open.
 *
 * "Show more" is under what it opens: there the top of the text stays, and when it closes, the button.
 */
export function useLine({ list, start, end, stopGlide }: Refs) {
  const folding = useRef<{ fold: Element; stop: () => void; done: () => void }>(undefined)
  const stop = () => folding.current?.stop()
  useEffect(() => stop, [])

  const onClickCapture = (event: MouseEvent<HTMLElement>) => {
    const area = event.currentTarget
    const line = event.target instanceof Element ? event.target.closest(LINE) : null
    const row = line?.closest(ROW) ?? line
    const fold = row?.parentElement
    if (!line || !fold || !start.current || !end.current) return
    stop()
    const opens = line.getAttribute("aria-expanded") !== "true"
    const under = row !== fold.firstElementChild
    const stays = opens && under ? fold : line
    const before = start.current
    const after = end.current
    const makeRoom = () => {
      const view = area.getBoundingClientRect()
      const bottom = fold.getBoundingClientRect().bottom
      const rest = after.getBoundingClientRect().top - bottom
      const hidden = bottom + (rest < TAIL ? rest : AIR) - (view.bottom - after.offsetHeight)
      const above = stays.getBoundingClientRect().top - (view.top + before.offsetHeight)
      const lacks = Math.min(hidden, above)
      if (lacks > 0) list.current?.hold(stays, lacks)
    }
    const shut = fold.getBoundingClientRect().height
    let grows = false
    const sizes = new ResizeObserver(() => {
      // It also says how high it is before it grows.
      if (fold.getBoundingClientRect().height === shut) return
      // What is in it had to come first: the panel has its time from here.
      if (!grows) {
        clearTimeout(timer)
        timer = setTimeout(done, LONGEST)
      }
      grows = true
      makeRoom()
    })
    const done = () => {
      if (opens) makeRoom()
      folding.current?.stop()
      if (opens || under) list.current?.hold(null)
    }
    // It was pressed, and opens once what is in it has come. The row may be another one by then.
    const late = () => {
      if (fold.isConnected && fold.getAttribute("aria-busy") === "true") timer = setTimeout(late, LONGEST)
      else done()
    }
    let timer = setTimeout(late, LONGEST)
    folding.current = {
      fold,
      done,
      stop: () => {
        sizes.disconnect()
        clearTimeout(timer)
        folding.current = undefined
      },
    }
    if (!opens && !under) return
    list.current?.hold(stays, -stopGlide())
    if (!opens) return
    sizes.observe(fold)
  }

  const onTransitionEnd = (event: TransitionEvent<HTMLElement>) => {
    if (event.propertyName !== "height" || !(event.target instanceof Element)) return
    if (folding.current?.fold.contains(event.target)) folding.current.done()
  }

  return {
    /** A panel is on its way: what moves with it does not glide as well. */
    isFolding: () => folding.current !== undefined,
    // The person's own scroll goes first.
    handlers: {
      onClickCapture,
      onTransitionEnd,
      onWheelCapture: stop,
      onTouchMoveCapture: stop,
      onPointerDownCapture: stop,
      onKeyDownCapture: stop,
    },
  }
}
