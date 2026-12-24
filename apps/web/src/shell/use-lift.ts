import { type DragControls, useDragControls } from "@veynode/ui"
import { type MouseEvent, type PointerEvent, type TouchEvent, useEffect, useEffectEvent, useRef, useState } from "react"

/** How long a finger rests on it to lift it; before that it scrolls the list. */
const LIFT = 250
/** How far it may tremble meanwhile. */
const SLOP = 8

type Options = {
  /** Which way its list goes. */
  axis: "x" | "y"
  onLift?: () => void
  /** Whether it is to be kept: not after Escape, or once its menu came. */
  onDrop: (keep: boolean) => void
}

/**
 * A row or a tab that can be dragged: with a mouse at once, with a finger after a rest. `item` is for the
 * `Reorder.Item` that moves, `handle` for the part that is pressed. Whatever scrolls the list keeps still while
 * something in it is `data-lifted`.
 *
 * A long press is also how a finger asks for the menu. That comes when the finger lets go of a row it did not drag:
 * before, there is no telling which of the two it will be, and no hurry to begin.
 */
export function useLift({ axis, onLift, onDrop }: Options) {
  const controls: DragControls = useDragControls()
  /** A finger that has not lifted it yet: where it came down, and its last event. */
  const press = useRef<{ x: number; y: number; timer: number; last: globalThis.PointerEvent } | undefined>(undefined)
  /** A finger is on it, and whether it was there long enough for the menu. */
  const finger = useRef<{ wantsMenu: boolean } | undefined>(undefined)
  const pressed = useRef<{ by: Element; pointer: number } | undefined>(undefined)
  /** Its menu came with this press. */
  const opened = useRef(false)
  const kept = useRef(true)
  const dragged = useRef(false)
  const [up, setUp] = useState(false)
  /**
   * It can be dragged only while it is pressed. One that can always be is measured whenever it renders, whatever its
   * `layoutDependency` says, and as its page slides back it would glide on its own.
   */
  const [canDrag, setCanDrag] = useState(false)

  const letGo = () => {
    clearTimeout(press.current?.timer)
    press.current = undefined
    setUp(false)
  }
  const cancel = () => {
    kept.current = false
    controls.stop()
    controls.cancel()
    letGo()
    setCanDrag(false)
    if (dragged.current) onDrop(false)
  }
  /** Its menu is asked for. False: later, if at all. */
  const onMenu = () => {
    if (finger.current) {
      finger.current.wantsMenu = true
      return false
    }
    cancel()
    opened.current = true
    return true
  }

  const giveUp = useEffectEvent(cancel)
  useEffect(() => {
    if (!up) return
    // Before what has the focus: a terminal would take it for its own.
    const escape = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return
      e.stopPropagation()
      giveUp()
    }
    window.addEventListener("keydown", escape, { capture: true })
    return () => window.removeEventListener("keydown", escape, { capture: true })
  }, [up])
  useEffect(() => {
    if (!canDrag) return
    // It may be let go beside the row. One that was dragged says so itself, once it has set off for its place.
    const release = () => dragged.current || setCanDrag(false)
    window.addEventListener("pointerup", release)
    window.addEventListener("pointercancel", release)
    return () => {
      window.removeEventListener("pointerup", release)
      window.removeEventListener("pointercancel", release)
    }
  }, [canDrag])
  useEffect(() => () => clearTimeout(press.current?.timer), [])

  return {
    up,
    onMenu,
    item: {
      drag: canDrag && axis,
      dragListener: false,
      dragControls: controls,
      dragElastic: 0,
      dragMomentum: false,
      onDragStart: () => {
        dragged.current = true
        // Or an App it is dragged over would have the pointer. Not from the press on: a click would miss its link.
        const { by, pointer } = pressed.current ?? {}
        if (by?.isConnected && pointer !== undefined) by.setPointerCapture(pointer)
        setUp(true)
        onLift?.()
      },
      onDragEnd: () => {
        letGo()
        setCanDrag(false)
        if (kept.current) onDrop(true)
      },
    },
    handle: {
      "data-lifted": up || undefined,
      onPointerDown: (e: PointerEvent) => {
        dragged.current = false
        opened.current = false
        finger.current = undefined
        if (e.button !== 0 || (e.target as Element).closest("input, [data-close]")) return
        kept.current = true
        setCanDrag(true)
        pressed.current = { by: e.currentTarget, pointer: e.pointerId }
        if (e.pointerType !== "touch") return controls.start(e)
        finger.current = { wantsMenu: false }
        const timer = window.setTimeout(() => {
          const { last } = press.current!
          press.current = undefined
          setUp(true)
          // To be felt, where the device can.
          navigator.vibrate?.(10)
          controls.start(last)
        }, LIFT)
        press.current = { x: e.clientX, y: e.clientY, timer, last: e.nativeEvent }
      },
      // A finger that moves before the row is lifted scrolls the list.
      onPointerMove: (e: PointerEvent) => {
        if (!press.current) return
        press.current.last = e.nativeEvent
        if (Math.hypot(e.clientX - press.current.x, e.clientY - press.current.y) > SLOP) letGo()
      },
      onPointerUp: (e: PointerEvent) => {
        letGo()
        const asks = finger.current?.wantsMenu && !dragged.current
        finger.current = undefined
        if (!asks) return
        const { clientX, clientY } = e
        e.currentTarget.dispatchEvent(
          new window.MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX, clientY }),
        )
      },
      // The finger that opened the menu does not tap as well.
      onTouchEnd: (e: TouchEvent) => opened.current && e.preventDefault(),
      onPointerCancel: () => {
        finger.current = undefined
        cancel()
      },
      // What was dragged is not opened as well.
      onClickCapture: (e: MouseEvent) => {
        if (!dragged.current || e.detail === 0) return
        e.preventDefault()
        e.stopPropagation()
      },
    },
  }
}
