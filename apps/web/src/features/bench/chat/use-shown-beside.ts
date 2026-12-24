import type { ShownItem, Timeline } from "@veynode/chat/log"
import { useMode, usePage } from "@veynode/navigation/react"
import { useEffect, useEffectEvent, useRef } from "react"

import { useOfSession } from "../../../data/node"
import { useAppNavigator } from "../../../navigation"
import { cameUp, mayComeUp } from "./coming-up"

/**
 * When a turn ends in which the agent showed something, that comes up beside the talk, where there is room for it. Not
 * over what the person looks at there, not while they write, and not again once they have closed it.
 */
export function useShownBeside(
  sessionId: string,
  timeline: Timeline | undefined,
  open: ((shown: ShownItem) => void) | undefined,
) {
  const { active } = usePage()
  const wide = useMode() !== "stack"
  const navigator = useAppNavigator()
  const tabs = useOfSession(sessionId, ({ state }) => state.bench.tabs)
  const running = timeline?.running
  const ran = useRef(false)
  const end = useEffectEvent(() => {
    const shown = timeline && lastShown(timeline)
    if (!shown || !open || !active || !wide) return
    if (!mayComeUp(sessionId, tabs, navigator.getState(), false)) return
    cameUp.set(sessionId, shown)
    open(shown)
  })
  useEffect(() => {
    if (ran.current && running === false) end()
    ran.current = running === true
  }, [running])
}

/** Of the last turn. */
function lastShown({ items }: Timeline): ShownItem | undefined {
  const last = items.findLast(({ kind }) => kind === "prompt" || kind === "shown")
  return last?.kind === "shown" ? last : undefined
}
