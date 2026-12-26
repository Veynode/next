import { type BenchTab, canSend, serverOfKey } from "@veynode/protocol"

import { nodes } from "../../data/node"

/**
 * Whose screen is in a tab: the id of that computer's Global. Undefined for any other tab. What runs in those runs on
 * their computer, but a screen is only looked at, and so can be beside a chat of any.
 */
const screenIn = (sessionId: string, tab: BenchTab): string | undefined =>
  tab.kind === "screen" ? tab.of : tab.kind === "desktop" ? nodes.of(sessionId).view.global?.session.id : undefined

/**
 * The Global a tab goes to: a screen to the one of its own computer. An App of another computer goes to none: there it
 * would look like one of that computer, but need this one too. In Tabs the person opens it from its own.
 */
export const globalOf = (sessionId: string, tab: BenchTab): string | undefined =>
  tab.kind === "app" && serverOfKey(tab.server).of !== undefined
    ? undefined
    : (screenIn(sessionId, tab) ?? nodes.of(sessionId).view.global?.session.id)

/** Whether a tab can go to that session. */
export function canTake(from: string, tab: BenchTab, to: string): boolean {
  const { node, view } = nodes.of(from)
  // It has not said yet what there is.
  if (!canSend(tab) || from === to || !view.global) return false
  const there = nodes.of(to)
  // One that nobody knows is looked for on the first computer.
  if (!there.node.has(to)) return false
  const screen = screenIn(from, tab)
  const { global, status } = there.view
  if (to === global?.session.id && globalOf(from, tab) !== to) return false
  if (there.node === node) return true
  return screen !== undefined && status === "online"
}

/** Takes a tab to another session. What it gives is its id there. */
export async function sendTab(from: string, tab: BenchTab, to: string): Promise<string> {
  if (!canTake(from, tab, to)) throw new Error("This tab cannot go there now")
  const { node } = nodes.of(from)
  const there = nodes.of(to)
  const of = screenIn(from, tab)
  if (there.node === node || of === undefined) return await node.sendTab(from, tab.id, to)
  const id = await there.node.request(
    "bench/open",
    there.view.global?.session.id === of
      ? { sessionId: to, kind: "desktop" }
      : { sessionId: to, kind: "screen", of, name: tab.kind === "screen" ? tab.name : nodes.of(from).name },
  )
  // Only now: a screen that did not get there stays where it was.
  await node.closeTabs(from, [tab.id])
  return id
}
