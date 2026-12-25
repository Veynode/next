import { useMutation } from "@tanstack/react-query"
import { type BenchTab, canMove } from "@veynode/protocol"
import { useStackState } from "@veynode/navigation/react"
import { atom, useAtom, useSetAtom } from "jotai"
import { useCallback, useEffect } from "react"

import { useNodes } from "../../data/node"
import type { Place } from "../../data/nodes"
import { nodeMutation } from "../../data/queries"
import { GLOBAL, isGlobal, useAppNavigator } from "../../navigation"
import { connected } from "../../shell/connected"
import { tell } from "../../shell/tell"
import { closeTabs } from "./close-tabs"
import { nextTab, placeAmongAll, placeAmongOwn } from "./next-tab"
import { isInGrid, paramOf } from "./tab-menu"

/** A tab that belongs to no chat. `key`: what the address says of it, and the overlays about it. */
export type GlobalTab = { key: string; sessionId: string; tab: BenchTab }

/** A page with nothing in it yet. Only this device has it, until it becomes something on one of the computers. */
const BLANK: GlobalTab = { key: "new", sessionId: "", tab: { id: "new", kind: "blank" } }
export const isBlank = (key: string | undefined): boolean => key === BLANK.key
const blankAtom = atom(false)

/** The one that was last in front, for an address that names none. */
let lastFront: string | undefined
/** Where one was last closed. */
let lastClosed: string | undefined

const tabsOf = ({ view: { global } }: Place): GlobalTab[] =>
  global?.bench.tabs
    .filter(canMove)
    .map((tab) => ({ key: paramOf(global.session.id, tab.id), sessionId: global.session.id, tab })) ?? []
/** The tabs of all computers, those of one together. */
const allOf = (places: Place[]) => places.flatMap(tabsOf)

export const useGlobalCount = (): number => allOf(useNodes().places).length

/** The address of a tab, or of the page as it was last. */
export function useGlobalHref(): (key?: string) => string {
  const navigator = useAppNavigator()
  return (key) => navigator.href(GLOBAL, {}, key === undefined ? undefined : { tab: key })
}

/**
 * Goes to a tab there. Called when the tab is asked for: what it gives goes there once the tab is known, but not if the
 * person has gone elsewhere meanwhile. It takes the place of a blank one.
 */
export function useBringGlobalTab() {
  const navigator = useAppNavigator()
  const setBlank = useSetAtom(blankAtom)
  return useCallback(
    (sessionId: string) => {
      const from = navigator.getState().stack.at(-1)?.key
      return (tabId: string) => {
        const { stack, search } = navigator.getState()
        if (stack.at(-1)?.key !== from) return
        const isHere = stack.some(isGlobal)
        if (isHere && isBlank(new URLSearchParams(search).get("tab") ?? lastFront)) setBlank(false)
        navigator.to(GLOBAL, {}, { search: { tab: paramOf(sessionId, tabId) }, replace: isHere })
      }
    },
    [navigator, setBlank],
  )
}

/** The screen of a computer, in its tab there. Undefined until it was heard of. */
export function useScreenTab({ node, view }: Place) {
  const hrefOf = useGlobalHref()
  const bring = useBringGlobalTab()
  const { mutate, isPending } = useMutation({
    ...nodeMutation("bench/open", node),
    onMutate: ({ sessionId }) => bring(sessionId),
    onSuccess: (id, _params, bringIt) => bringIt(id),
  })
  if (!view.global) return undefined
  const { session, bench } = view.global
  const tab = bench.tabs.find(({ kind }) => kind === "desktop")
  return {
    /** Of the tab, when there is one already. */
    href: tab && hrefOf(paramOf(session.id, tab.id)),
    open: () => mutate({ sessionId: session.id, kind: "desktop" }),
    isOpening: isPending,
  }
}

/** The tabs of Global as one strip, and the one in front: the address says which. */
export function useGlobalTabs() {
  const navigator = useAppNavigator()
  const { places } = useNodes()
  const { stack, search } = useStackState()
  const bring = useBringGlobalTab()
  const [hasBlank, setBlank] = useAtom(blankAtom)
  // While its page slides away the address is another's.
  const named = stack.some(isGlobal) ? (new URLSearchParams(search).get("tab") ?? undefined) : undefined
  const tabs = hasBlank || isBlank(named) ? [...allOf(places), BLANK] : allOf(places)
  const byKey = (key: string | undefined) => tabs.find((tab) => tab.key === key)
  /** It may be on a computer that has not said yet what it has. */
  const isComing =
    named !== undefined && !byKey(named) && places.some(({ view }) => view.status === "connecting" && !view.global)
  // Nobody comes to a sign-in by chance: that would take its page from the device where it goes on.
  const usual = tabs.find(({ tab }) => tab.kind !== "web" || tab.signIn?.is !== "going")
  const front = isComing ? undefined : (byKey(named) ?? byKey(lastFront) ?? usual)
  const frontKey = front?.key
  useEffect(() => {
    if (frontKey !== undefined) lastFront = frontKey
  }, [frontKey])

  const go = (key: string | undefined) =>
    navigator.to(GLOBAL, {}, { ...(key !== undefined && { search: { tab: key } }), replace: true })
  const keysOf = (all: GlobalTab[]) => all.map(({ key }) => key)
  /** Another tab comes to the front, where one of these was. */
  const goOnWithout = (keys: string[]) => {
    const next = nextTab(keysOf(tabs), frontKey, keys)
    if (next !== frontKey) go(next)
  }
  /** Those of them that can be closed now, by computer. */
  const closable = (keys: string[]) =>
    places.flatMap((place) => {
      const closing = tabsOf(place).filter(({ key }) => keys.includes(key))
      return closing.length > 0 && connected(place.node) ? [{ place, closing }] : []
    })
  const drop = (keys: string[]) => {
    if (keys.some(isBlank)) setBlank(false)
    const all = closable(keys).map(({ place, closing }) => {
      const { sessionId } = closing[0]!
      return { place, sessionId, tabs: closing.map(({ tab }) => tab) }
    })
    if (all.length === 0) return
    lastClosed = all.at(-1)!.sessionId
    const wasInFront = front && keys.includes(front.key) ? front : undefined
    const goBack = (one: GlobalTab) => () => {
      const { stack, overlays } = navigator.getState()
      // Whoever is elsewhere by now stays there.
      if (stack.some(isGlobal) && !isInGrid(overlays)) bring(one.sessionId)(one.tab.id)
    }
    closeTabs(all, wasInFront && goBack(wasInFront))
  }
  const closers = places.filter(({ view }) => view.global?.bench.canReopen)
  const closer = closers.find(({ view }) => view.global?.session.id === lastClosed) ?? closers[0]
  return {
    tabs,
    front,
    isComing,
    canReopen: closer !== undefined,
    select: go,
    addBlank: () => {
      setBlank(true)
      go(BLANK.key)
    },
    close: (keys: string[]) => {
      goOnWithout([...closable(keys).flatMap(({ closing }) => keysOf(closing)), ...keys.filter(isBlank)])
      drop(keys)
    },
    /** The same, and the address stays: the grid is over the page, and says itself where to go on. */
    closeInGrid: drop,
    reopen: () => {
      const sessionId = closer?.view.global?.session.id
      if (!closer || sessionId === undefined || !connected(closer.node)) return
      closer.node.request("bench/reopen", { sessionId }).then(bring(sessionId), tell)
    },
    /** Each computer keeps the order of its own: `to` is among all of them. */
    move: (key: string, to: number) => {
      const place = places.find((one) => tabsOf(one).some((tab) => tab.key === key))
      if (!place?.view.global || !connected(place.node)) return
      const { session, bench } = place.view.global
      const own = tabsOf(place)
      const at = placeAmongOwn(keysOf(tabs), keysOf(own), key, to)
      const { id } = byKey(key)!.tab
      const ids = (all: BenchTab[]) => all.map((tab) => tab.id)
      const among = placeAmongAll(ids(bench.tabs), ids(own.map(({ tab }) => tab)), id, at)
      void place.node.moveTab(session.id, id, among).catch(tell)
    },
    /** It goes to a chat, which the caller sees to. */
    letGo: (key: string) => goOnWithout([key]),
  }
}
