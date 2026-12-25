import { type RefObject, useEffect, useLayoutEffect, useRef } from "react"

export type HeldRoomProps = {
  /** All that scrolls. */
  content: RefObject<HTMLElement | null>
  /** What is before the first row and after the last one: as high as what covers the view there. */
  start: RefObject<HTMLElement | null>
  end: RefObject<HTMLElement | null>
  /** The row that began the turn. */
  turn: string | undefined
  /** Which time it is in that turn, as an id. Another one holds the room anew. */
  by: string | undefined
  /** Whether a row is still there. */
  has: (id: string) => boolean
  /** What comes is the past: nobody sees anything go. */
  still: boolean
}

/**
 * What was last in the talk goes, and what comes in its place is lower at first: the talk stays as high as it was, so
 * nothing above moves down, and up again a moment later. The next turn begins in what is left of the room.
 *
 * It is given back at another width, when the turn itself is gone, as after a change of its message, and with the next
 * turn if it is so high that nothing of the talk would be seen above it.
 *
 * It stands before the list, as its effect has to come before that of the list: until then the list has the height it
 * had, and only after that it looks where its end is.
 */
export function HeldRoom({ content, start, end, turn, by, has, still }: HeldRoomProps) {
  const before = useRef({ turn, by })
  useLayoutEffect(() => {
    const last = before.current
    if (turn === last.turn && by === last.by) return
    before.current = { turn, by }
    const el = content.current
    if (!el) return
    const isGone = last.turn !== undefined && !has(last.turn)
    if (still || isGone || (turn !== last.turn && isTooHigh(el, start.current, end.current))) el.style.minHeight = ""
    else if (by && by !== last.by) el.style.minHeight = getComputedStyle(el).height
  })

  useEffect(() => {
    let width = 0
    const watch = new ResizeObserver(([entry]) => {
      const now = entry?.contentRect.width
      // A page under another one has none, and is as it was when it is back.
      if (!now || now === width) return
      if (width && content.current) content.current.style.minHeight = ""
      width = now
    })
    // It is as wide as the content, and no higher when more comes.
    if (start.current) watch.observe(start.current)
    return () => watch.disconnect()
  }, [content, start])
  return null
}

/** Of a view at the end of the talk, the room would take all that nothing covers. */
function isTooHigh(content: HTMLElement, start: HTMLElement | null, end: HTMLElement | null): boolean {
  const view = content.closest('[data-slot="transcript-viewport"]')
  if (!view || !start || !end) return true
  const room = content.getBoundingClientRect().bottom - end.getBoundingClientRect().bottom
  return room > view.clientHeight - start.offsetHeight - end.offsetHeight
}
