import { useAtom } from "jotai"
import { type PointerEvent, type Ref, useRef } from "react"

import { foundAtom } from "./found"

/** A finger that went so far has found out what the trackpad is for. */
const FOUND_PX = 40

type TouchPadProps = {
  ref: Ref<HTMLDivElement>
  /** The button of the mouse is held. */
  drags: boolean
}

/**
 * Under the picture on an upright phone, so that no finger covers it. `use-hands.ts` listens to it, and to its two
 * buttons by `data-button`. On its side a phone has no room for it: there the picture is the trackpad.
 */
export function TouchPad({ ref, drags }: TouchPadProps) {
  const [found, setFound] = useAtom(foundAtom)
  const from = useRef({ x: 0, y: 0 })
  const down = (e: PointerEvent) => void (from.current = { x: e.clientX, y: e.clientY })
  const move = (e: PointerEvent) => {
    if (!found && Math.hypot(e.clientX - from.current.x, e.clientY - from.current.y) > FOUND_PX) setFound(true)
  }
  // Beside a keyboard that leaves little, all of what is left is for the pointer.
  const button =
    "absolute bottom-0 grid h-14 w-1/2 place-items-center in-data-stack-keyboard:[@container_desk_(max-height:480px)]:hidden"
  return (
    <div
      ref={ref}
      data-slot="trackpad"
      role="application"
      aria-label="Trackpad"
      onPointerDown={down}
      onPointerMove={move}
      className="relative mx-3 mt-2.5 hidden min-h-0 flex-1 touch-none overflow-hidden text-xs text-muted-foreground select-none [-webkit-touch-callout:none] pointer-coarse:block sideways:hidden in-data-stack-keyboard:[@container_desk_(max-height:480px)]:after:hidden! in-data-stack-keyboard:[@container_desk_(max-height:360px)]:invisible"
    >
      {drags && <span className="pointer-events-none absolute inset-x-0 top-3.5 text-center">Move to drag</span>}
      {!found && !drags && (
        <p className="pointer-events-none absolute inset-x-4 top-0 bottom-14 grid place-items-center text-center text-sm font-medium text-foreground">
          Slide here to move the pointer
        </p>
      )}
      <div data-slot="trackpad-button" data-button="1" className={`${button} left-0`}>
        Click
      </div>
      <div data-slot="trackpad-button" data-button="3" className={`${button} right-0`}>
        Right click
      </div>
    </div>
  )
}
