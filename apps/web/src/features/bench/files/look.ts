import { atom, useAtom } from "jotai"
import { useCallback, useMemo } from "react"

/** How the files of a session are looked at. It outlasts the tab, which is only there while it is in front. */
type Look = {
  /** The open folders, by path. */
  open: ReadonlySet<string>
  /** The file that is shown. */
  file: string | undefined
  /** What is looked for. */
  text: string
}

const FIRST: Look = { open: new Set(), file: undefined, text: "" }
const looksAtom = atom<ReadonlyMap<string, Look>>(new Map())

export function useLook(sessionId: string): [Look, (change: Partial<Look>) => void] {
  const [look, change] = useAtom(
    useMemo(
      () =>
        atom(
          (get) => get(looksAtom).get(sessionId) ?? FIRST,
          (get, set, to: Partial<Look>) => {
            const all = get(looksAtom)
            set(looksAtom, new Map(all).set(sessionId, { ...(all.get(sessionId) ?? FIRST), ...to }))
          },
        ),
      [sessionId],
    ),
  )
  return [look, useCallback((to) => change(to), [change])]
}
