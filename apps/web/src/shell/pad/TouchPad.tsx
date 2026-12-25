import type { Ref } from "react"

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
  const button = "absolute bottom-0 grid h-14 w-1/2 place-items-center"
  return (
    <div
      ref={ref}
      data-slot="trackpad"
      role="application"
      aria-label="Trackpad"
      className="relative mx-3 mt-2.5 hidden min-h-0 flex-1 touch-none overflow-hidden text-xs text-muted-foreground select-none [-webkit-touch-callout:none] pointer-coarse:block sideways:hidden"
    >
      {drags && <span className="pointer-events-none absolute inset-x-0 top-3.5 text-center">Move to drag</span>}
      <div data-slot="trackpad-button" data-button="1" className={`${button} left-0`}>
        Click
      </div>
      <div data-slot="trackpad-button" data-button="3" className={`${button} right-0`}>
        Right click
      </div>
    </div>
  )
}
