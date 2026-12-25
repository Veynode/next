import { PAGE_RESTS_MS, type TabSignIn } from "@veynode/protocol"
import { atom, getDefaultStore } from "jotai"

import type { NodeStore } from "../../../data/node"
import { LivePage } from "./page"

/** A page that this window has itself, in a webview: see WebViews.tsx. */
export type PageHere = { tabId: string; live: LivePage }
/** Where it is drawn: in the box with this anchor. Undefined: nobody looks at it, and it goes on out of sight. */
export type Drawn = {
  width: number
  height: number
  scale: number
  corners: Corners
  /** The person's mouse is a finger to it. */
  isTouched: boolean
}
/** Which of the sheet's lower corners the page is in: over them it is cut as the sheet is. */
export type Corners = { left: boolean; right: boolean }

/** One webview is a program of its own. The ones used last stay for a while when nobody looks at them. */
const MOST = 6

const store = getDefaultStore()
export const pagesHereAtom = atom<readonly PageHere[]>([])
export const drawnAtom = atom<Record<string, Drawn | undefined>>({})
/** What stands over a webview, by tab: it is not where the rest of the tab is. */
export const overAtom = atom<Record<string, HTMLElement | undefined>>({})
export const anchorOf = (tabId: string) => `--${tabId}`

/** The page of a tab, which starts once its webview is there. */
export function pageHere(
  node: NodeStore,
  sessionId: string,
  tab: { id: string; url: string; title?: string | undefined; signIn?: TabSignIn | undefined },
): LivePage {
  const pages = store.get(pagesHereAtom)
  const known = pages.find(({ tabId }) => tabId === tab.id)
  if (known) {
    store.set(pagesHereAtom, [...pages.filter((one) => one !== known), known])
    return known.live
  }
  const live = new LivePage(node, sessionId, tab)
  live.onGone = () => dropHere(tab.id)
  // The person comes back to it with a code from their mail, however long that takes.
  if (tab.signIn?.is === "going") awaited.add(live)
  store.set(pagesHereAtom, [...pages, { tabId: tab.id, live }])
  const drawn = store.get(drawnAtom)
  const unseen = pages.filter(({ tabId }) => !drawn[tabId])
  for (const { tabId } of unseen.slice(0, Math.max(0, pages.length + 1 - MOST))) dropHere(tabId)
  return live
}

const awaited = new WeakSet<LivePage>()
const resting = new Map<string, ReturnType<typeof setTimeout>>()

function goOn(tabId: string): void {
  clearTimeout(resting.get(tabId))
  resting.delete(tabId)
}

/** Nobody looks at it from now on. */
function rest(tabId: string): void {
  goOn(tabId)
  const timer = setTimeout(async () => {
    const live = store.get(pagesHereAtom).find((one) => one.tabId === tabId)?.live
    const goesOn = live && (awaited.has(live) || (await live.isInUse()))
    // Somebody looks at it again.
    if (resting.get(tabId) !== timer) return
    if (goesOn) rest(tabId)
    else dropHere(tabId)
  }, PAGE_RESTS_MS)
  resting.set(tabId, timer)
}

function dropHere(tabId: string): void {
  goOn(tabId)
  const pages = store.get(pagesHereAtom)
  pages.find((one) => one.tabId === tabId)?.live.close()
  store.set(
    pagesHereAtom,
    pages.filter((one) => one.tabId !== tabId),
  )
}

export function drawHere(tabId: string, drawn: Drawn | undefined): void {
  store.set(drawnAtom, { ...store.get(drawnAtom), [tabId]: drawn })
  if (drawn) goOn(tabId)
  else if (store.get(pagesHereAtom).some((one) => one.tabId === tabId)) rest(tabId)
}
