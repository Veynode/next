import { useMutation } from "@tanstack/react-query"
import { type BenchTab, canSend, OWN_APPS, type OwnApp, type Params } from "@veynode/protocol"
import { useMode, useStackState } from "@veynode/navigation/react"
import { useCallback, useEffect, useMemo } from "react"

import { nodes, useOfSession, usePlace } from "../../data/node"
import { nodeMutation } from "../../data/queries"
import { isBench, sessionPages, useAppNavigator } from "../../navigation"
import { connected } from "../../shell/connected"
import { useOpenTabThere } from "../../shell/server-sign-in"
import { tell } from "../../shell/tell"
import { closeTabs } from "./close-tabs"
import { keepFront, lastFrontOf } from "./front-tab"
import { nextTab, placeAmongAll } from "./next-tab"
import { usePoint } from "./pointed"
import { globalOf, sendTab } from "./send-tab"
import {
  afterClosing,
  arrange,
  type Arrangement,
  isSplit,
  moveOver,
  panesOf,
  paneWith,
  type Path,
  resize,
  type Side,
  splitOff,
} from "./split"
import { isInGrid } from "./tab-menu"
import { useBringGlobalTab } from "./use-global"
import { keepSplit, useSplit } from "./use-split"

type Wanted =
  | { kind: "blank" }
  | { kind: "terminal"; instead?: string | undefined; for?: "browser"; signsInTo?: string }
  | { kind: "chat" | "details" | "files" | "desktop"; instead?: string | undefined }
  | { kind: "own"; app: OwnApp; instead?: string | undefined }
  | { kind: "web"; url?: string | undefined; instead?: string | undefined }
  | { kind: "app"; appId: string }
  | { kind: "screen"; of: string; name: string; instead?: string | undefined }
  | { kind: "entry"; server: string; of?: string | undefined; tool: string; instead?: string | undefined }
  | { kind: "file"; path: string; instead?: string | undefined }

const KINDS: Record<BenchTab["kind"], true> = {
  blank: true,
  details: true,
  files: true,
  desktop: true,
  screen: true,
  web: true,
  file: true,
  own: true,
  app: true,
  chat: true,
  terminal: true,
}
/** Not a kind that only a newer Veynode, on another computer, has. */
const isShown = (tab: BenchTab) => Object.hasOwn(KINDS, tab.kind) && (tab.kind !== "own" || OWN_APPS.includes(tab.app))

/** How many tabs are beside a session. */
export const useTabCount = (sessionId: string) =>
  useOfSession(sessionId, (view) => view.state.bench).tabs.filter(isShown).length

/**
 * Goes to a tab beside a session, and opens the bench for it. Called when the tab is asked for: what it gives goes there
 * once the tab is known, but not if the person has left the chat or closed the bench meanwhile. One of Global is on the
 * page of that.
 */
export function useBringTab(sessionId: string) {
  const navigator = useAppNavigator()
  const isInGlobal = usePlace(sessionId).view.global?.session.id === sessionId
  const bringThere = useBringGlobalTab()
  return useCallback(() => {
    if (isInGlobal) return bringThere(sessionId)
    const isOpen = () => navigator.getState().stack.some(isBench)
    const wasOpen = isOpen()
    return (tab: string) => {
      const isHere = navigator.getState().stack.some(({ params }) => params.sessionId === sessionId)
      if (isHere && (!wasOpen || isOpen()))
        navigator.to(sessionPages.bench, { sessionId }, { search: { tab }, replace: isOpen() })
    }
  }, [navigator, sessionId, isInGlobal, bringThere])
}

/** Takes a tab from its session, or from Global, to a chat, and goes there. */
export function useSendTab() {
  const navigator = useAppNavigator()
  return (from: string, tab: BenchTab, to: string) => {
    const { node } = nodes.of(from)
    if (!connected(node)) return
    const go = (id: string) => {
      const { stack } = navigator.getState()
      const isThere = stack.some(({ params }) => params.sessionId === to)
      const replace = isThere && stack.some(isBench)
      navigator.to(sessionPages.bench, { sessionId: to }, { search: { tab: id }, replace })
    }
    const sent = sendTab(from, tab, to)
    // On another computer it is a new one, which has yet to be there.
    if (nodes.of(to).node !== node) return void sent.then(go).catch(tell)
    sent.catch(tell)
    go(tab.id)
  }
}

/**
 * Opens a tab beside a session and goes to it. What comes after the answer is settled when it is asked: what was pressed
 * may be gone by then, or show another chat. `opening`: what was asked for and is not there yet.
 */
function useOpeningTab(sessionId: string) {
  const { mutate, isPending, variables } = useMutation({
    mutationFn: useOpenTabThere(),
    onMutate: useBringTab(sessionId),
    onSuccess: (id, _params, bring) => bring(id),
  })
  const point = usePoint()
  const open = useCallback(
    (what: Wanted) => {
      if (what.kind === "file") point(sessionId, what.path)
      mutate({ sessionId, ...what } as Params<"bench/open">)
    },
    [mutate, sessionId, point],
  )
  return { open, opening: isPending ? variables : undefined }
}

export const useOpenTab = (sessionId: string) => useOpeningTab(sessionId).open

/**
 * The tabs beside a session, which the node keeps, and the one in front: the address says which. Where the bench is
 * split, it is the one in front in the pane that is used, and this device knows what is in front in the others.
 * `isBench`: asked by the bench itself, which a phone still shows while it slides away and the address is another's.
 */
export function useBenchTabs(sessionId: string, asked?: { isBench: true }) {
  const navigator = useAppNavigator()
  const phone = useMode() === "stack"
  const { stack, search } = useStackState()
  const page = stack.find(isBench)
  const place = usePlace(sessionId)
  const { node: there, view } = place
  const loaded = useOfSession(sessionId, (view) => view.loaded)
  const { tabs: all, canReopen } = useOfSession(sessionId, (view) => view.state.bench)
  const tabs = useMemo(() => all.filter(isShown), [all])
  const named = page ? new URLSearchParams(search).get("tab") : null
  const wanted = all.some((tab) => tab.id === named && !isShown(tab)) ? null : named

  const kept = useSplit(sessionId)
  // A phone has no room for two panes. It leaves them as they are, for when the window is wide again.
  const now = useMemo(
    () => arrange(phone ? undefined : kept, idsOf(tabs), wanted ?? undefined),
    [phone, kept, tabs, wanted],
  )
  const { layout, used } = now
  const keeps = Boolean(page) && loaded && !phone
  useEffect(() => {
    if (keeps) keepSplit(sessionId, now)
  }, [keeps, sessionId, now])

  const byId = (id: string | null | undefined) => tabs.find((tab) => tab.id === id)
  const isLeaving = !page && phone && asked?.isBench
  const front: BenchTab | undefined =
    !page && !isLeaving
      ? undefined
      : wanted !== null
        ? byId(wanted)
        : isSplit(layout)
          ? byId(panesOf(layout).find(({ id }) => id === used)?.front)
          : (byId(lastFrontOf(sessionId)) ?? tabs[0])
  const frontId = front?.id
  useEffect(() => {
    if (frontId !== undefined) keepFront(sessionId, frontId)
  }, [sessionId, frontId])

  /** Without a tab it is a blank page. */
  const select = (tab: string | undefined) =>
    navigator.to(
      sessionPages.bench,
      { sessionId },
      { ...(tab !== undefined && { search: { tab } }), replace: navigator.getState().stack.some(isBench) },
    )
  const bring = useBringTab(sessionId)
  const put = (next: Arrangement, id: string) => {
    keepSplit(sessionId, next)
    select(id)
  }
  const { open, opening } = useOpeningTab(sessionId)
  // As in `useOpeningTab`.
  const reopening = useMutation({
    ...nodeMutation("bench/reopen", there),
    onMutate: bring,
    onSuccess: (id, _params, bring) => bring(id),
  })
  /** Splits off the only tab of a pane: a blank one stays there. */
  const splitting = useMutation({
    mutationFn: () => there.request("bench/open", { sessionId, kind: "blank" }),
    onMutate:
      ({ id, side, beside }: { id: string; side: Side; beside: number }) =>
      (blank: string) =>
        put(splitOff(now, id, beside, side, blank), id),
    onSuccess: (blank, _params, split) => split(blank),
  })
  /** Another tab comes to the front, where one of these was. */
  const goOnWithout = (ids: string[]) => {
    let next = nextTab(idsOf(tabs), front?.id, ids)
    if (isSplit(layout)) {
      const closing = afterClosing(now, ids)
      keepSplit(sessionId, closing)
      const left = idsOf(tabs).filter((id) => !ids.includes(id))
      const after = arrange(closing, left, undefined)
      next = panesOf(after.layout).find(({ id }) => id === after.used)?.front
    }
    if (page && (next === undefined || next !== front?.id)) select(next)
  }
  const drop = (ids: string[]) => {
    const wasInFront = front && ids.includes(front.id) ? front.id : undefined
    const goBack = (id: string) => () => {
      if (!isInGrid(navigator.getState().overlays)) bring()(id)
    }
    closeTabs(
      [{ place, sessionId, tabs: tabs.filter(({ id }) => ids.includes(id)) }],
      wasInFront === undefined ? undefined : goBack(wasInFront),
    )
  }
  const panes = panesOf(layout).map((pane) => ({
    id: pane.id,
    tabs: pane.tabs.flatMap((id) => byId(id) ?? []),
    front: pane.id === used ? front : byId(pane.front),
  }))
  return {
    tabs,
    /** One, or more where the bench is split: the tabs in each, and the one in front there. */
    panes,
    /** Where they stand. */
    layout,
    used,
    canReopen,
    front,
    /** The address names a tab that is not there. */
    gone: wanted !== null && !front && tabs.length > 0,
    select,
    /** Goes to the tab, and opens the bench for it. */
    open,
    opening,
    reopen: () => reopening.mutate({ sessionId }),
    /** Among the tabs of its pane. */
    move: (id: string, to: number) => {
      if (!connected(there)) return
      const at = placeAmongAll(idsOf(all), paneWith(now, id)?.tabs ?? idsOf(tabs), id, to)
      void there.moveTab(sessionId, id, at).catch(tell)
    },
    /** Gives the tab a pane of its own, on that side of `beside`. The only one there leaves a blank one behind. */
    splitOff: (id: string, side: Side, beside: number) => {
      const pane = paneWith(now, id)
      if (pane?.id !== beside || pane.tabs.length > 1) return put(splitOff(now, id, beside, side), id)
      splitting.mutate({ id, side, beside })
    },
    /** To the end of another pane. */
    moveOver: (id: string, to: number) => {
      if (!connected(there)) return
      void there.moveTab(sessionId, id, all.length - 1).catch(tell)
      put(moveOver(now, id, to), id)
    },
    resize: (path: Path, share: number) => keepSplit(sessionId, { ...now, layout: resize(layout, path, share) }),
    close: (ids: string[]) => {
      if (!connected(there)) return
      goOnWithout(ids)
      drop(ids)
    },
    /** The same, and the address stays: the grid is over the bench, and says itself where to go on. */
    closeInGrid: (ids: string[]) => {
      if (connected(there)) drop(ids)
    },
    /** These go to another session, which the caller sees to. */
    letGo: goOnWithout,
    /** To Global, or to another chat. */
    canLeave: (id: string) => view.global !== undefined && all.some((tab) => tab.id === id && canSend(tab)),
    canGoGlobal: (id: string) => {
      const tab = all.find((one) => one.id === id)
      return tab !== undefined && canSend(tab) && globalOf(sessionId, tab) !== undefined
    },
    toGlobal: (id: string) => {
      const tab = all.find((one) => one.id === id)
      const to = tab && globalOf(sessionId, tab)
      if (to === undefined || !connected(there)) return
      const isScreen = tab?.kind === "screen"
      if (!isScreen) goOnWithout([id])
      // Its computer may be away, and then it stays.
      sendTab(sessionId, tab!, to).then(() => isScreen && goOnWithout([id]), tell)
    },
  }
}

const idsOf = (tabs: BenchTab[]) => tabs.map(({ id }) => id)
