import { attachSelection } from "@veynode/chat/log"
import type { WindowSaid, WindowShot } from "@veynode/protocol"
import { toast } from "@veynode/ui"
import { useEffect, useEffectEvent, useRef } from "react"

import { nodes } from "../../data/node"
import { NEW_CHAT, unsent } from "../../data/unsent"
import { windowBridge } from "../../data/web"
import { tell } from "../../shell/tell"
import { useAppNavigator } from "../../navigation"
import { useOpenSession } from "./session-link"

/** Who used the chat that is open not longer ago than this means that one. */
const JUST_NOW_MS = 60_000
/** By then the node has given up on the words in the window. */
const TEXT_MS = 15_000

/**
 * Both Command keys were pressed in another app: the window there goes along with the next words. In the chat that is
 * open if the person was just at it, or else in a new one.
 */
export function useFrontWindow(startNew: () => void) {
  const navigator = useAppNavigator()
  const open = useOpenSession()
  const usedAt = useRef(Number.NEGATIVE_INFINITY)
  /** Who waits for the words of which picture. */
  const waiting = useRef(new Map<string, (text: string | undefined) => void>())

  const take = useEffectEvent(({ shot, app, picture, problem }: WindowShot) => {
    if (!picture) return void toast.error(problem)
    const isJustNow = performance.now() - usedAt.current < JUST_NOW_MS
    const isChat = nodes.view().sessions.some(({ id, agent }) => id === open && agent !== undefined)
    const chat = open !== undefined && isChat && isJustNow ? open : NEW_CHAT
    usedAt.current = performance.now()
    if (chat === NEW_CHAT) startNew()
    else {
      if (navigator.getState().overlays.length > 0) navigator.closeOverlay()
      document.querySelector<HTMLElement>(`[data-chat="${CSS.escape(chat)}"] textarea`)?.focus({ preventScroll: true })
    }
    const { mimeType, data } = picture
    const file = new File([Uint8Array.fromBase64(data)], `${app}.${mimeType === "image/png" ? "png" : "jpg"}`, {
      type: mimeType,
    })
    const isMade = unsent.addMade(chat, file).catch(tell)
    const { promise, resolve } = Promise.withResolvers<string | undefined>()
    waiting.current.set(shot, resolve)
    setTimeout(resolve, TEXT_MS, undefined)
    const text = promise.then(async (words) => {
      // It stands behind the picture.
      await isMade
      waiting.current.delete(shot)
      return words ? [attachSelection({ app, text: words })] : []
    })
    void unsent.addComing(chat, app, text)
  })

  useEffect(() => {
    const bridge = windowBridge()
    if (!bridge) return
    const use = () => void (usedAt.current = performance.now())
    window.addEventListener("pointerdown", use, true)
    window.addEventListener("keydown", use, true)
    const unlisten = bridge.listen((said: WindowSaid) => {
      if (!("command" in said)) return
      if (said.command === "shot") take(said)
      else if (said.command === "shot-text") waiting.current.get(said.shot)?.(said.text)
    })
    return () => {
      window.removeEventListener("pointerdown", use, true)
      window.removeEventListener("keydown", use, true)
      unlisten()
    }
  }, [])
}
