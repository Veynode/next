import { ChevronDownIcon, ChevronLeftIcon, ChevronRightIcon, ChevronUpIcon } from "lucide-react"
import { type PointerEvent, type TouchEvent, useEffect, useEffectEvent, useRef } from "react"

import { pushStick, stickPlace, stickSpeed } from "../../shell/pad/glide"

/** How far the ball goes along, in px. */
const TRAVEL = 8
/** What an arrow key scrolls, in px. */
const STEP = 80
const KEYS: Partial<Record<string, [x: number, y: number]>> = {
  ...{ ArrowUp: [0, -STEP], ArrowDown: [0, STEP] },
  ...{ ArrowLeft: [-STEP, 0], ArrowRight: [STEP, 0] },
}

/** Scrolls as long as its ball is pushed, and faster the further. For one hand, where two fingers are hard. */
export function ScrollStick({ onScroll }: { onScroll: (x: number, y: number) => void }) {
  const ball = useRef<HTMLSpanElement>(null)
  const frame = useRef(0)
  /** The finger that has it, and where it took it. */
  const taken = useRef<{ id: number; x: number; y: number } | undefined>(undefined)
  const by = useRef({ x: 0, y: 0 })

  const show = () => {
    const { x, y } = stickPlace(by.current)
    if (ball.current) ball.current.style.translate = `${x * TRAVEL}px ${y * TRAVEL}px`
  }
  const leave = () => {
    if (!taken.current) return
    cancelAnimationFrame(frame.current)
    taken.current = undefined
    by.current = { x: 0, y: 0 }
    if (ball.current) delete ball.current.dataset.held
    show()
  }
  const press = (e: PointerEvent<HTMLButtonElement>) => {
    if (taken.current || e.button !== 0) return
    e.currentTarget.setPointerCapture(e.pointerId)
    taken.current = { id: e.pointerId, x: e.clientX, y: e.clientY }
    if (ball.current) ball.current.dataset.held = ""
    let before = performance.now()
    const go = (now: number) => {
      const ms = Math.max(0, now - before)
      before = now
      onScroll(stickSpeed(by.current.x) * ms, stickSpeed(by.current.y) * ms)
      frame.current = requestAnimationFrame(go)
    }
    frame.current = requestAnimationFrame(go)
  }
  const push = (e: PointerEvent) => {
    if (taken.current?.id !== e.pointerId) return
    const pushed = pushStick(taken.current, { x: e.clientX, y: e.clientY })
    taken.current = { id: e.pointerId, ...pushed.from }
    by.current = pushed.by
    show()
  }
  const left = useEffectEvent(leave)
  useEffect(() => {
    // A phone does not always tell the button that the finger has left, nor that the app has.
    const ended = (e: globalThis.PointerEvent) => void (e.pointerId === taken.current?.id && left())
    const hidden = () => void (document.hidden && left())
    document.addEventListener("pointerup", ended, true)
    document.addEventListener("pointercancel", ended, true)
    document.addEventListener("visibilitychange", hidden)
    return () => {
      document.removeEventListener("pointerup", ended, true)
      document.removeEventListener("pointercancel", ended, true)
      document.removeEventListener("visibilitychange", hidden)
      cancelAnimationFrame(frame.current)
      taken.current = undefined
    }
  }, [])
  const touchEnded = (e: TouchEvent) => void (e.targetTouches.length === 0 && leave())

  return (
    <button
      type="button"
      aria-label="Scroll"
      className="relative grid size-10 flex-none touch-none place-items-center rounded-lg bg-muted text-muted-foreground outline-none select-none [-webkit-touch-callout:none]"
      onMouseDown={(e) => e.preventDefault()}
      onPointerDown={press}
      onPointerMove={push}
      onLostPointerCapture={leave}
      onTouchEnd={touchEnded}
      onTouchCancel={touchEnded}
      onContextMenu={(e) => e.preventDefault()}
      onKeyDown={(e) => {
        const step = KEYS[e.key]
        if (!step) return
        e.preventDefault()
        onScroll(...step)
      }}
    >
      <ChevronUpIcon className="absolute top-px size-2.5" />
      <ChevronDownIcon className="absolute bottom-px size-2.5" />
      <ChevronLeftIcon className="absolute left-px size-2.5" />
      <ChevronRightIcon className="absolute right-px size-2.5" />
      <span ref={ball} data-slot="scroll-ball" className="relative size-4 rounded-full" />
    </button>
  )
}
