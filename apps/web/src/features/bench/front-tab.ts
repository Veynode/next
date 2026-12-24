import { getDefaultStore } from "jotai"

import { savedAtom } from "../../shell/use-saved"

/** So many sessions keep it. The one that was changed longest ago goes first. */
const MOST = 100

/** By session, the one that was changed last at the end. */
type Fronts = [sessionId: string, tab: string][]

const frontsAtom = savedAtom("bench-fronts", (saved): Fronts =>
  (Array.isArray(saved) ? (saved as unknown[]) : []).flatMap((one) => {
    const [id, tab] = Array.isArray(one) ? (one as unknown[]) : []
    return typeof id === "string" && typeof tab === "string" ? [[id, tab]] : []
  }),
)

/** The tab that was last in front on this device: for an address that names none, also after the page was loaded again. */
export const lastFrontOf = (sessionId: string): string | undefined =>
  getDefaultStore()
    .get(frontsAtom)
    .find(([id]) => id === sessionId)?.[1]

export function keepFront(sessionId: string, tab: string): void {
  if (lastFrontOf(sessionId) === tab) return
  const store = getDefaultStore()
  const others = store.get(frontsAtom).filter(([id]) => id !== sessionId)
  store.set(frontsAtom, [...others, [sessionId, tab] satisfies Fronts[number]].slice(-MOST))
}
