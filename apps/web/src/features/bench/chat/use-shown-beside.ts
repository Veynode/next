import type { ShownItem, Timeline } from "@veynode/chat/log"
import { useMode, usePage } from "@veynode/navigation/react"
import type { BenchTab } from "@veynode/protocol"
import { useEffect, useEffectEvent, useRef } from "react"

import { useOfSession } from "../../../data/node"
import { isBench, useAppNavigator } from "../../../navigation"

/** By session, what came up beside it last by itself. */
const cameUp = new Map<string, ShownItem>()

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
    if (!shown || !open || !active || !wide || isWriting()) return
    const { stack, search } = navigator.getState()
    const before = cameUp.get(sessionId)
    if (!stack.some(isBench)) {
      if (before) return
    } else {
      const front = tabs.find(({ id }) => id === new URLSearchParams(search).get("tab"))
      if (!front || (front.kind !== "blank" && !(before && isOf(front, before)))) return
    }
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

const isOf = (tab: BenchTab, { path, url }: ShownItem) =>
  (tab.kind === "file" && tab.path === path) || (tab.kind === "web" && url !== undefined && isSameSite(tab.url, url))

const isSameSite = (one: string, other: string) =>
  URL.canParse(one) && URL.canParse(other) && new URL(one).origin === new URL(other).origin

function isWriting(): boolean {
  const at = document.activeElement
  if (at instanceof HTMLTextAreaElement || at instanceof HTMLInputElement) return at.value !== ""
  return at instanceof HTMLElement && at.isContentEditable && at.textContent !== ""
}
