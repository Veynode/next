import { useRef } from "react"

const KEYS: Record<"upright" | "flat", Record<string, 1 | -1>> = {
  upright: { ArrowLeft: -1, ArrowRight: 1 },
  flat: { ArrowUp: -1, ArrowDown: 1 },
}

/** The line between two parts, which is dragged, or moved with the arrow keys. A double click puts it back. */
export function Divider({
  label,
  upright,
  share,
  className = "",
  shareAt,
  onDraw,
  onShare,
  onStep,
  onReset,
}: {
  label: string
  /** Between a left part and a right one. */
  upright: boolean
  /** What it says of itself, from 0 to 1. */
  share: number
  className?: string
  /** The share with the line under the pointer. */
  shareAt: (point: { clientX: number; clientY: number }) => number | undefined
  /** While it is dragged. */
  onDraw: (share: number) => void
  /** Once it is let go. */
  onShare: (share: number) => void
  /** To the right or down, or back. */
  onStep: (by: 1 | -1) => void
  onReset: () => void
}) {
  const dragged = useRef<number>(undefined)
  return (
    <div
      role="separator"
      aria-orientation={upright ? "vertical" : "horizontal"}
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(share * 100)}
      tabIndex={0}
      className={[
        "relative z-(--layer-divider) flex-none touch-none bg-border outline-none select-none before:absolute",
        "after:pointer-events-none after:absolute after:top-1/2 after:left-1/2 after:-translate-1/2 after:rounded-full after:bg-muted-foreground after:opacity-0 after:transition-opacity hover:after:opacity-100 focus-visible:after:opacity-100 active:after:opacity-100",
        upright
          ? "w-px cursor-col-resize before:inset-y-0 before:-left-1 before:w-[9px] after:h-10 after:w-1 pointer-coarse:before:-left-2 pointer-coarse:before:w-4"
          : "h-px cursor-row-resize before:inset-x-0 before:-top-1 before:h-[9px] after:h-1 after:w-10 pointer-coarse:before:-top-2 pointer-coarse:before:h-4",
        className,
      ].join(" ")}
      onPointerDown={(e) => {
        if (e.button !== 0) return
        // No text selection, and no focus ring left behind by the mouse.
        e.preventDefault()
        e.currentTarget.setPointerCapture(e.pointerId)
      }}
      onPointerMove={(e) => {
        const to = e.currentTarget.hasPointerCapture(e.pointerId) ? shareAt(e) : undefined
        if (to === undefined) return
        dragged.current = to
        onDraw(to)
      }}
      onLostPointerCapture={() => {
        if (dragged.current !== undefined) onShare(dragged.current)
        dragged.current = undefined
      }}
      onDoubleClick={onReset}
      onKeyDown={(e) => {
        const step = KEYS[upright ? "upright" : "flat"][e.key]
        if (!step) return
        e.preventDefault()
        onStep(step)
      }}
    />
  )
}
