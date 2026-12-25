import * as React from "react"
import { cn } from "cn"

import { useSidebar } from "./sidebar"

/** What the sidebar measures folded to its icons (collapsible="icon", variant="inset"). */
const RAIL = 66
const STEP = 16
/** How wide the sidebar may be, in px. `reserve`: what the window keeps for the page beside it, down to `min`. */
export const sidebarSize = { default: 256, min: 220, max: 420, reserve: 512 }
const { min, max, reserve } = sidebarSize

/** The value for `--sidebar-width`, kept to the room the window has. */
const sidebarWidth = (px: number) => `min(${px}px, max(${min}px, 100vw - ${reserve}px))`

/** The sidebar's own width transition, in ms. */
const GLIDE = 200

/**
 * The handle on a left sidebar's edge: drag to resize, drag far in to fold the sidebar to
 * its icons and out again to open it, double-click for the default width. The arrow keys do the same.
 * Goes inside a `<Sidebar collapsible="icon">`. The width is drawn while dragging and reported once,
 * on release.
 */
function SidebarResizer({
  width,
  onWidthChange,
  className,
  ...props
}: Omit<React.ComponentProps<"div">, "ref"> & {
  width: number
  onWidthChange: (width: number) => void
}) {
  const { open, setOpen } = useSidebar()
  const ref = React.useRef<HTMLDivElement>(null)
  const drag = React.useRef<{ x: number; width: number } | null>(null)
  const glideUntil = React.useRef(0)

  const wrapper = () => ref.current?.closest<HTMLElement>('[data-slot="sidebar-wrapper"]')
  const draw = React.useCallback((value: number) => {
    const container = ref.current?.closest<HTMLElement>('[data-slot="sidebar-container"]')
    // The gap that keeps its room in the page. Each has the width as its own: nothing hands it down.
    const gap = container?.parentElement?.querySelector<HTMLElement>(':scope > [data-slot="sidebar-gap"]')
    for (const part of [container, gap]) part?.style.setProperty("--sidebar-width", sidebarWidth(value))
  }, [])
  React.useLayoutEffect(() => draw(width), [draw, width])

  const fit = (value: number) => Math.round(Math.max(min, Math.min(max, window.innerWidth - reserve, value)))
  const save = (value: number) => {
    draw(value)
    onWidthChange(value)
  }
  const wantedAt = (from: { x: number; width: number }, x: number) => from.width + x - from.x
  const foldsAt = (wanted: number) => wanted < (min + RAIL) / 2

  return (
    <div
      ref={ref}
      role="separator"
      aria-orientation="vertical"
      aria-label="Resize sidebar"
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={width}
      tabIndex={0}
      data-slot="sidebar-resizer"
      className={cn(
        "absolute inset-y-0 right-0 z-(--layer-divider) w-2 cursor-col-resize touch-none outline-none select-none pointer-coarse:w-4",
        "after:pointer-events-none after:absolute after:top-1/2 after:left-1/2 after:h-10 after:w-1 after:-translate-1/2 after:rounded-full after:bg-muted-foreground after:opacity-0 after:transition-[opacity,height] after:duration-150",
        "hover:after:h-14 hover:after:opacity-100 focus-visible:after:h-14 focus-visible:after:opacity-100 active:after:h-14 active:after:opacity-100",
        className,
      )}
      onPointerDown={(e) => {
        if (e.button !== 0) return
        // No text selection, and no focus ring left behind by the mouse.
        e.preventDefault()
        e.currentTarget.setPointerCapture(e.pointerId)
        const shown = e.currentTarget.parentElement?.closest('[data-slot="sidebar-container"]')
        drag.current = { x: e.clientX, width: shown?.getBoundingClientRect().width ?? width }
        document.documentElement.style.cursor = "col-resize"
      }}
      onPointerMove={(e) => {
        if (!drag.current || e.clientX === drag.current.x) return
        const wanted = wantedAt(drag.current, e.clientX)
        const folds = foldsAt(wanted)
        if (folds === open) {
          setOpen(!folds)
          glideUntil.current = e.timeStamp + GLIDE
        }
        // It follows the pointer at once, except while it glides between folded and open.
        wrapper()?.toggleAttribute("data-resizing", e.timeStamp >= glideUntil.current)
        if (!folds) draw(fit(wanted))
      }}
      onPointerUp={(e) => {
        const from = drag.current
        drag.current = null
        if (!from || e.clientX === from.x) return
        const wanted = wantedAt(from, e.clientX)
        if (!foldsAt(wanted)) save(fit(wanted))
      }}
      onLostPointerCapture={() => {
        // Still dragging: the system took the pointer away.
        if (drag.current) draw(width)
        drag.current = null
        wrapper()?.removeAttribute("data-resizing")
        document.documentElement.style.cursor = ""
      }}
      onDoubleClick={() => {
        setOpen(true)
        save(sidebarSize.default)
      }}
      onKeyDown={(e) => {
        const step = e.key === "ArrowRight" ? STEP : e.key === "ArrowLeft" ? -STEP : 0
        if (step === 0) return
        e.preventDefault()
        if (!open) setOpen(step > 0)
        else if (step < 0 && width <= min) setOpen(false)
        else save(fit(width + step))
      }}
      {...props}
    />
  )
}

export { SidebarResizer }
