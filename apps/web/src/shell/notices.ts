import type { NoticesLet } from "@veynode/protocol"
import { toast } from "@veynode/ui"
import { getDefaultStore, useAtomValue } from "jotai"
import { useEffect } from "react"

import { nodes, useNodes } from "../data/node"
import { placeKey } from "../data/nodes"
import { BravePushOff, endPush, pushAddress } from "../data/push"
import { windowBridge } from "../data/web"
import { sessionPages, useAppNavigator } from "../navigation"
import { isIos } from "./install"
import { tell } from "./tell"
import { usePageHere } from "./use-fit"
import { oneOf, savedAtom } from "./use-saved"

/** What this browser is told of: nothing, an agent that waits for the person, or also one that is done. */
export const noticesAtom = savedAtom("notices", oneOf(["off", "waits", "all"]), true)

/** Why this browser cannot show any, in two words, and what helps. */
export function noNotices(): [problem: string, reason: string] | undefined {
  if (!isSecureContext) return ["Needs https", "A browser shows notifications only of pages with https."]
  // Only the system knows: `letHere`.
  if (windowBridge()) return undefined
  if (!("PushManager" in window && "serviceWorker" in navigator))
    return isIos(navigator)
      ? [
          "Home Screen first",
          "In Safari press Share, then Add to Home Screen. Open Veynode from there, and switch it on.",
        ]
      : ["Not possible", "This browser has no notifications for pages that are closed."]
  if (Notification.permission === "denied")
    return ["Blocked", "Allow notifications of Veynode in the settings of this browser or device, then open it again."]
  return undefined
}

/** Whether the system lets the window show some. The node of this computer knows: it shows them. */
export async function letHere(ask: boolean): Promise<NoticesLet> {
  const here = nodes.view().places.find(({ isHere }) => isHere)
  if (!here) throw new Error("Veynode on this computer cannot be reached")
  return (await here.node.request("notices/allow", { ask })).let
}

/** To be called on a press: only then a browser asks the person. */
export async function allowNotices(): Promise<void> {
  const bridge = windowBridge()
  if (bridge) {
    if ((await letHere(true)) === "allowed") return
    throw new Error("Allow notifications of Veynode in System Settings, Notifications")
  }
  if ((await Notification.requestPermission()) !== "granted") throw new Error("Notifications were not allowed")
  await pushAddress()
}

const reachable = () => nodes.view().places.filter(({ view }) => view.status === "online")

export async function endNotices(): Promise<void> {
  const endpoint = windowBridge() ? undefined : await endPush()
  // It has no address any more, and the window of this computer is not to lose its own by that.
  if (!windowBridge() && endpoint === undefined) return
  // One that is off finds out when it writes to that address.
  await Promise.allSettled(reachable().map(({ node }) => node.request("notices/remove", { endpoint })))
}

/** The computers that are there: another text once one is connected anew. */
function useThere(): string {
  const { places } = useNodes()
  const there = places.filter(({ view }) => view.status === "online")
  return there.map(placeKey).join(" ")
}

/** Tells each computer that this browser wants to hear of its chats, whenever one is connected anew. */
function useRegister(names: string) {
  const wanted = useAtomValue(noticesAtom)
  useEffect(() => {
    if (wanted === "off" || names === "" || noNotices()) return
    if (!windowBridge() && Notification.permission !== "granted") return
    void (async () => {
      const push = windowBridge() ? undefined : await pushAddress()
      // Switched off meanwhile.
      if (getDefaultStore().get(noticesAtom) !== wanted) return
      const done = wanted === "all"
      await Promise.all(reachable().map(({ node }) => node.request("notices/set", { done, push })))
    })().catch((error: unknown) => console.warn("Not every computer can send notifications here:", error))
  }, [wanted, names])
}

const offeredAtom = savedAtom("notices-offered", (saved) => saved === true)

/**
 * To somebody who has just done by hand what an agent waited for: once on each device, where it has none yet.
 * `onPushOff`: shows what to do in Brave.
 */
export function offerNotices(onPushOff: () => void): void {
  const store = getDefaultStore()
  if (store.get(noticesAtom) !== "off" || store.get(offeredAtom) || noNotices()) return
  store.set(offeredAtom, true)
  const allow = () =>
    void allowNotices().then(
      () => store.set(noticesAtom, "waits"),
      (error: Error) => (error instanceof BravePushOff ? onPushOff() : tell(error)),
    )
  toast.offer("Hear when an agent needs you", "Turn on", allow, { sticker: "laptop", detail: "On this device" })
}

/** So often a page says that it is used: a node takes the person for gone a minute after the last time. */
const SAY_MS = 10_000
const USES = ["pointerdown", "pointermove", "keydown", "wheel", "touchmove"] as const

/** When the person last used this page. */
let usedAt = 0
// A phone that nobody uses turns itself off, and who reads there touches nothing.
const isHeld = () => matchMedia("(pointer: coarse)").matches
const isInFront = () => !document.hidden && (isHeld() || document.hasFocus())
const sayUsed = (ago: number | null) => {
  for (const { node } of reachable()) node.request("notices/attend", { ago }).catch(() => {})
}

/** Tells the computers while the person uses this page. They need no notification then, on no device. */
function attend(): () => void {
  let saidAt = 0
  let later: ReturnType<typeof setTimeout> | undefined
  const say = (ago: number | null) => {
    clearTimeout(later)
    later = undefined
    saidAt = ago === null ? 0 : Date.now()
    sayUsed(ago)
  }
  const use = () => {
    if (!isInFront()) return
    usedAt = Date.now()
    const wait = saidAt + SAY_MS - usedAt
    if (wait <= 0) say(0)
    else later ??= setTimeout(() => say(Date.now() - usedAt), wait)
  }
  const look = () => {
    if (isInFront()) use()
    else if (saidAt > 0) say(null)
  }
  // The focus may only have gone into an App on the page.
  const blurred = () => setTimeout(look)
  const holding = isHeld() ? setInterval(look, 2 * SAY_MS) : undefined
  for (const type of USES) window.addEventListener(type, use, { capture: true, passive: true })
  window.addEventListener("focus", look)
  window.addEventListener("blur", blurred)
  document.addEventListener("visibilitychange", look)
  look()
  return () => {
    clearTimeout(later)
    clearInterval(holding)
    for (const type of USES) window.removeEventListener(type, use, { capture: true })
    window.removeEventListener("focus", look)
    window.removeEventListener("blur", blurred)
    document.removeEventListener("visibilitychange", look)
  }
}

/** Whoever looks at the app sees in it what the notifications said. */
async function clearShown(): Promise<void> {
  if (document.hidden) return
  const shown = await (await navigator.serviceWorker?.getRegistration())?.getNotifications()
  for (const notification of shown ?? []) notification.close()
  await navigator.clearAppBadge?.()
}

/** Notifications of the chats: see `Notices` of the node, which finds out when there is something to tell. */
export function Notices(): null {
  const navigator = useAppNavigator()
  const pageHere = usePageHere()
  const { places } = useNodes()
  const there = useThere()
  useRegister(there)
  useEffect(attend, [])
  // One that was not there yet did not hear it, and takes a chat for unseen that is open here.
  useEffect(() => {
    if (there !== "" && usedAt > 0 && isInFront()) sayUsed(Date.now() - usedAt)
  }, [there])
  useEffect(() => {
    // The chat goes on to what is to be done by hand: see `useTakeFromAddress`.
    const open = (sessionId: string, take?: string, task?: string) => {
      // Its page has what came of it, and what it asks.
      if (task !== undefined && take === undefined) navigator.to(pageHere("/scheduled/$taskId"), { taskId: task })
      else navigator.to(sessionPages.session, { sessionId }, { search: { take } })
    }
    // The window has no push service: it hears of the chats on other computers while it is there.
    const bridge = windowBridge()
    const here = bridge && places.find(({ isHere }) => isHere)
    if (here)
      for (const { node } of places)
        node.onNotice = (notice) => void here.node.request("notices/show", { notice }).catch(console.warn)
    const unlisten = bridge?.onNoticePressed(({ sessionId, take, task }) => {
      if (sessionId !== "" || task !== undefined) open(sessionId, take, task)
    })
    // One was pressed: see service-worker.ts.
    const hear = ({ data }: MessageEvent<{ open?: string; take?: string; task?: string } | null>) => {
      if (typeof data?.open === "string") open(data.open, data.take, data.task)
    }
    const { serviceWorker } = window.navigator
    serviceWorker?.addEventListener("message", hear)
    return () => {
      unlisten?.()
      serviceWorker?.removeEventListener("message", hear)
    }
  }, [places, navigator, pageHere])
  useEffect(() => {
    const clear = () => void clearShown().catch(() => {})
    clear()
    document.addEventListener("visibilitychange", clear)
    return () => document.removeEventListener("visibilitychange", clear)
  }, [])
  return null
}
