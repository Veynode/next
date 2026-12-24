import { useMode } from "@veynode/navigation/react"
import type { BenchTab } from "@veynode/protocol"
import { type ReactNode, useLayoutEffect, useRef } from "react"

import { titleOf } from "../look"
import { paramOf } from "../tab-menu"
import { showsTab } from "./sights"

/** An App is a page of its own, which nobody can look into. */
const BLIND = new Set<BenchTab["kind"]>(["app", "own", "blank"])

/** What is in the tab in front. On a phone its last look is kept, for its card in the grid. Its `key` is the tab's. */
export function TabPanel({ sessionId, tab, children }: { sessionId: string; tab: BenchTab; children: ReactNode }) {
  const panel = useRef<HTMLDivElement>(null)
  const phone = useMode() === "stack"
  const isLookedAt = phone && !BLIND.has(tab.kind)
  const key = paramOf(sessionId, tab.id)
  // React takes the element out of the page only after this has been cleaned up.
  useLayoutEffect(() => (isLookedAt && panel.current ? showsTab(key, panel.current) : undefined), [isLookedAt, key])
  return (
    <div ref={panel} role="tabpanel" aria-label={titleOf(sessionId, tab)} className="flex min-h-0 flex-1 flex-col">
      {children}
    </div>
  )
}
