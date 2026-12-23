import { useRef } from "react"

/** What was run before, in every console, as long as the app is open. */
const written: string[] = []

/** The arrow keys go through what was written before, as in a shell. */
export function useWritten() {
  const at = useRef(0)
  const unfinished = useRef("")
  return {
    add: (text: string) => {
      if (written.at(-1) !== text) written.push(text)
      at.current = 0
    },
    back: (now: string) => {
      if (at.current >= written.length) return undefined
      if (at.current === 0) unfinished.current = now
      return written.at(-++at.current)
    },
    forward: () => {
      if (at.current === 0) return undefined
      return --at.current === 0 ? unfinished.current : written.at(-at.current)
    },
  }
}
