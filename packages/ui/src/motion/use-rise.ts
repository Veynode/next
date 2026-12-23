import { type RefObject, useLayoutEffect, useRef } from "react"

import { rise } from "./signals"

/** For the element with the words of a line that says what goes on: other words rise into the place of the last ones. */
export function useRise(words: string): RefObject<HTMLSpanElement | null> {
  const place = useRef<HTMLSpanElement>(null)
  const last = useRef(words)
  useLayoutEffect(() => {
    if (last.current === words) return
    last.current = words
    if (place.current) rise(place.current)
  }, [words])
  return place
}
