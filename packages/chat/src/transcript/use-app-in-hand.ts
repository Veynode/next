import type { VirtualListHandle } from "@veynode/virtual-list"
import { type RefObject, useEffect } from "react"

import type { useGlide } from "./use-glide"

/** Where an App runs in the talk, and what is pressed on a touch screen before it has the touches. */
const ROOM = '[data-slot="app-room"]'
const USE = '[data-slot="app-use"]'
/** This close to the end the list follows it. */
const END = 24

type Refs = {
  area: RefObject<HTMLElement | null>
  list: RefObject<VirtualListHandle | null>
  glide: ReturnType<typeof useGlide>
}

/**
 * An App that is used at the end of the talk stays where it is. What is done in it may make the composer higher or
 * bring steps of the agent, and a list that follows its end would pull the App away under the finger that drags in it.
 *
 * The page hears nothing of a press in the frame but that it has lost the focus. On a touch screen a drag does not even
 * do that: there it counts from the press that gives the App its touches.
 *
 * Whoever then turns to the composer has the end over it again, and so has a keyboard that comes up.
 */
export function useAppInHand({ area, list, glide }: Refs) {
  useEffect(() => {
    const view = area.current
    if (!view) return
    let held: { room: Element; y: number } | undefined
    const left = () => view.scrollHeight - view.clientHeight - view.scrollTop
    const yOf = (room: Element) => room.getBoundingClientRect().top - view.getBoundingClientRect().top
    const hold = (room: Element, up = 0) => {
      list.current?.hold(room, up)
      held = { room, y: yOf(room) }
    }
    const take = (el: Element | null) => {
      const room = el?.closest(ROOM)
      if (!room || !view.contains(room) || held?.room === room || left() > END) return
      hold(room, -glide.stop())
    }
    /**
     * Returns whether the end is to come back: not when it has gone far away meanwhile. `lost`: how much lower the view
     * has just become, which is not the end's doing.
     */
    const letGo = (lost = 0) => {
      if (!held) return false
      held = undefined
      list.current?.hold(null)
      return left() > 0 && left() - lost < (view.clientHeight + lost) / 2
    }

    const onBlur = () => take(document.activeElement)
    const onClick = (event: MouseEvent) => take((event.target as Element).closest(USE))
    const onDown = (event: PointerEvent) => {
      const at = event.target as Element
      // In the talk itself nothing moves under what is pressed there.
      if (view.contains(at) || !letGo()) return
      list.current?.scrollToEnd({ onJump: (px) => glide.by(px, view.clientHeight) })
    }
    // The list itself lets go then.
    const onAct = () => (held = undefined)
    // A scroll that began in the frame is the reader's as well, and nothing else says so.
    const onScroll = () => {
      if (!held) return
      if (!held.room.isConnected) held = undefined
      else if (Math.abs(yOf(held.room) - held.y) >= 1) hold(held.room)
    }
    let height = view.clientHeight
    const sizes = new ResizeObserver(() => {
      if (view.clientHeight === height) return
      const lost = Math.max(0, height - view.clientHeight)
      height = view.clientHeight
      if (letGo(lost)) list.current?.scrollToEnd()
    })
    sizes.observe(view)
    const acts = ["wheel", "touchmove", "pointerdown", "keydown"] as const
    for (const act of acts) view.addEventListener(act, onAct, { capture: true, passive: true })
    window.addEventListener("blur", onBlur)
    view.addEventListener("click", onClick)
    view.addEventListener("scroll", onScroll, { passive: true })
    document.addEventListener("pointerdown", onDown, { capture: true })
    return () => {
      sizes.disconnect()
      for (const act of acts) view.removeEventListener(act, onAct, { capture: true })
      window.removeEventListener("blur", onBlur)
      view.removeEventListener("click", onClick)
      view.removeEventListener("scroll", onScroll)
      document.removeEventListener("pointerdown", onDown, { capture: true })
    }
  }, [area, list, glide])
}
