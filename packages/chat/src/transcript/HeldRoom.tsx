import { type RefObject, useEffect, useLayoutEffect, useRef } from "react"

export type HeldRoomProps = {
  /** All that scrolls. */
  content: RefObject<HTMLElement | null>
  /** Something in it that is as wide as it is, and no higher when more comes. */
  ruler: RefObject<HTMLElement | null>
  /** Which time it is, as an id. Another one holds the room anew, and none gives it back. */
  by: string | undefined
  /** What comes is the past: nobody sees anything go. */
  still: boolean
}

/**
 * What was last in the talk goes, and what comes in its place is lower at first: the talk stays as high as it was, so
 * nothing above moves down, and up again a moment later. At another width the room is given back as well.
 *
 * It stands before the list, as its effect has to come before that of the list: until then the list has the height it
 * had, and only after that it looks where its end is.
 */
export function HeldRoom({ content, ruler, by, still }: HeldRoomProps) {
  const before = useRef(by)
  useLayoutEffect(() => {
    if (by === before.current) return
    before.current = by
    const el = content.current
    if (el) el.style.minHeight = by && !still ? getComputedStyle(el).height : ""
  }, [content, by, still])

  useEffect(() => {
    let width = 0
    const watch = new ResizeObserver(([entry]) => {
      const now = entry?.contentRect.width
      // A page under another one has none, and is as it was when it is back.
      if (!now || now === width) return
      if (width && content.current) content.current.style.minHeight = ""
      width = now
    })
    if (ruler.current) watch.observe(ruler.current)
    return () => watch.disconnect()
  }, [content, ruler])
  return null
}
