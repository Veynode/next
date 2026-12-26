import { useAtomValue } from "jotai"
import { ChevronsUpDownIcon } from "lucide-react"
import { type PointerEvent, type TouchEvent, useEffect, useEffectEvent, useRef, useState } from "react"

import { foundAtom } from "../../shell/pad/found"
import { pushStick, stickPlace, stickSpeed } from "../../shell/pad/glide"

/** How far the ball goes along, in px. */
const TRAVEL = 6
/** The words stay so long after the finger, which may only have tapped. */
const READ_MS = 2500
/** What an arrow key scrolls, in px. */
const STEP = 80
const KEYS: Partial<Record<string, [x: number, y: number]>> = {
  ...{ ArrowUp: [0, -STEP], ArrowDown: [0, STEP] },
  ...{ ArrowLeft: [-STEP, 0], ArrowRight: [STEP, 0] },
}

/**
 * Scrolls as long as its ball is pushed, and faster the further. For one hand, where two fingers are hard. Pressed, it
 * says so: some take it for what moves the pointer.
 */
export function ScrollStick({ onScroll }: { onScroll: (x: number, y: number) => void }) {
  const ball = useRef<HTMLSpanElement>(null)
  const frame = useRef(0)
  /** The finger that has it, and where it took it. */
  const taken = useRef<{ id: number; x: number; y: number } | undefined>(undefined)
  const by = useRef({ x: 0, y: 0 })
  const [says, setSays] = useState(false)
  const [pushes, setPushes] = useState(false)
  const found = useAtomValue(foundAtom)
  const hush = useRef<ReturnType<typeof setTimeout>>(undefined)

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
    hush.current = setTimeout(() => setSays(false), READ_MS)
    show()
  }
  const press = (e: PointerEvent<HTMLButtonElement>) => {
    if (taken.current || e.button !== 0) return
    e.currentTarget.setPointerCapture(e.pointerId)
    taken.current = { id: e.pointerId, x: e.clientX, y: e.clientY }
    if (ball.current) ball.current.dataset.held = ""
    clearTimeout(hush.current)
    setSays(true)
    setPushes(false)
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
    if (stickSpeed(Math.max(Math.abs(pushed.by.x), Math.abs(pushed.by.y))) > 0) setPushes(true)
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
      clearTimeout(hush.current)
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
      <span ref={ball} data-slot="scroll-ball" className="grid size-7 place-items-center rounded-full">
        <ChevronsUpDownIcon className="size-4" />
      </span>
      {/* Above the finger. Whoever knows the trackpad needs no words while it scrolls. */}
      {says && !(found && pushes) && (
        <span className="pointer-events-none absolute bottom-full z-10 mb-3 animate-in rounded-full bg-black/75 px-3 py-1 text-xs whitespace-nowrap text-white fade-in">
          {found ? "Push to scroll" : "This scrolls. Slide below to move the pointer"}
        </span>
      )}
    </button>
  )
}
