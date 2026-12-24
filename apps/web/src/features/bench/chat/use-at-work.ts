import { useMode, usePage, useStackState } from "@veynode/navigation/react"
import type { BenchTab } from "@veynode/protocol"
import { atom, useSetAtom } from "jotai"
import { useEffect, useEffectEvent, useRef } from "react"

import { nodes, useOfSession, usePlace } from "../../../data/node"
import { type Place, showsDesktop } from "../../../data/nodes"
import { isBench, useAppNavigator } from "../../../navigation"
import { useBringTab } from "../use-tabs"
import { closeInTalkAtom } from "./app-in-talk"
import { cameUp, mayComeUp } from "./coming-up"

/** The screens that agents have used, by session and tab: who looks at one only watches until they say otherwise. */
export const watchedAtom = atom<string[]>([])
export const watchedKey = (sessionId: string, tabId: string) => `${sessionId}/${tabId}`

/** The sessions where something has come up in this turn: once the person has closed it, nothing else does. */
const cameInTurn = new Set<string>()

/** Whoever sits at a computer sees its screen anyway. */
function isToWatch(tab: BenchTab, place: Place): boolean {
  if (tab.kind !== "desktop" && tab.kind !== "screen") return true
  const its = tab.kind === "desktop" ? place : nodes.of(tab.of)
  return (tab.kind === "desktop" || its.node.has(tab.of)) && !its.isHere && showsDesktop(its)
}

/** The tab with what the agent uses now, if there is something to watch in it. */
function useAtWork(sessionId: string): BenchTab | undefined {
  const place = usePlace(sessionId)
  const tab = useOfSession(sessionId, ({ loaded, state: { atWork, bench } }) =>
    loaded && atWork ? bench.tabs.find(({ id }) => id === atWork) : undefined,
  )
  return tab && isToWatch(tab, place) ? tab : undefined
}

/** It comes up beside the talk as the agent begins with it, where there is room and it is in nobody's way. */
export function useAtWorkBeside(sessionId: string) {
  const { active } = usePage()
  const wide = useMode() !== "stack"
  const navigator = useAppNavigator()
  const bringTab = useBringTab(sessionId)
  const tabs = useOfSession(sessionId, ({ state }) => state.bench.tabs)
  const isOver = useOfSession(sessionId, ({ loaded, state }) => loaded && !state.atWork)
  const tab = useAtWork(sessionId)
  const watch = useSetAtom(watchedAtom)
  const closeInTalk = useSetAtom(closeInTalkAtom)
  /** Apps the agent has used in a tab. Without it they would go on in the talk. */
  const apps = useRef(new Map<string, string>())
  const come = useEffectEvent((id: string) => {
    if (!active || !wide || !mayComeUp(sessionId, tabs, navigator.getState(), !cameInTurn.has(sessionId))) return
    cameUp.set(sessionId, id)
    cameInTurn.add(sessionId)
    bringTab()(id)
  })
  useEffect(() => {
    if (isOver) cameInTurn.delete(sessionId)
  }, [isOver, sessionId])
  useEffect(() => {
    if (!tab) return
    if (tab.kind === "app") apps.current.set(tab.id, tab.appId)
    if (tab.kind === "desktop" || tab.kind === "screen") {
      const key = watchedKey(sessionId, tab.id)
      watch((now) => (now.includes(key) ? now : [...now, key]))
    }
    come(tab.id)
    // The rest of a tab, such as its title, changes while the agent uses it.
  }, [tab?.id, sessionId])
  useEffect(() => {
    for (const [id, appId] of apps.current)
      if (!tabs.some((one) => one.id === id)) {
        apps.current.delete(id)
        closeInTalk(appId)
      }
  }, [tabs, closeInTalk])
}

/** What leads to the tab from the talk. Undefined where it is in front already. */
export function useShowAtWork(sessionId: string): { tab: BenchTab; show: () => void } | undefined {
  const tab = useAtWork(sessionId)
  const bringTab = useBringTab(sessionId)
  const { stack, search } = useStackState()
  if (!tab || (stack.some(isBench) && new URLSearchParams(search).get("tab") === tab.id)) return undefined
  return { tab, show: () => bringTab()(tab.id) }
}
