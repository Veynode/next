import { atom, useAtomValue, useSetAtom } from "jotai"
import { useCallback } from "react"

/** The lines a link has pointed at. Another one with each press, also of the same link: then it is shown once more. */
export type Pointed = { press: number; first: number; last: number }

/** By session and file. The node knows the tabs, and not what in them this page's reader is at. */
const pointedAtom = atom<ReadonlyMap<string, Pointed>>(new Map())
const keyOf = (sessionId: string, path: string) => `${sessionId}:${path}`

export const usePointed = (sessionId: string, path: string) => useAtomValue(pointedAtom).get(keyOf(sessionId, path))

let presses = 0

/** Points at lines of a file in its tab. Without lines it is opened otherwise, and none are pointed at any more. */
export function usePoint() {
  const set = useSetAtom(pointedAtom)
  return useCallback(
    (sessionId: string, path: string, lines?: readonly [first: number, last: number]) =>
      set((before) => {
        const key = keyOf(sessionId, path)
        if (!lines && !before.has(key)) return before
        const now = new Map(before)
        if (lines) now.set(key, { press: ++presses, first: lines[0], last: lines[1] })
        else now.delete(key)
        return now
      }),
    [set],
  )
}
