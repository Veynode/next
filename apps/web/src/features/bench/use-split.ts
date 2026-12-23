import { atom, getDefaultStore, useAtomValue } from "jotai"
import { useMemo } from "react"

import { savedAtom } from "../../shell/use-saved"
import { type Arrangement, isSplit, readArrangement } from "./split"

/** So many sessions keep how their bench is laid out. The one that was changed longest ago goes first. */
const MOST = 100

/** By session, the one that was changed last at the end. */
type Splits = [sessionId: string, split: Arrangement][]

const splitsAtom = savedAtom("bench-splits", (saved): Splits =>
  (Array.isArray(saved) ? (saved as unknown[]) : []).flatMap((one) => {
    const [id, value] = Array.isArray(one) ? (one as unknown[]) : []
    const split = readArrangement(value)
    return typeof id === "string" && split ? [[id, split]] : []
  }),
)
const splitOf = (splits: Splits, sessionId: string) => splits.find(([id]) => id === sessionId)?.[1]

/** Keeps it on this device: another has another screen. A bench that is not split is nothing to keep. */
export function keepSplit(sessionId: string, arrangement: Arrangement): void {
  const store = getDefaultStore()
  const all = store.get(splitsAtom)
  const split = isSplit(arrangement.layout) ? arrangement : undefined
  if (JSON.stringify(splitOf(all, sessionId)) === JSON.stringify(split)) return
  const others = all.filter(([id]) => id !== sessionId)
  store.set(splitsAtom, split ? [...others, [sessionId, split] satisfies Splits[number]].slice(-MOST) : others)
}

export const useSplit = (sessionId: string): Arrangement | undefined =>
  // Of its own session only, so that another's change draws nothing here.
  useAtomValue(useMemo(() => atom((get) => splitOf(get(splitsAtom), sessionId)), [sessionId]))
