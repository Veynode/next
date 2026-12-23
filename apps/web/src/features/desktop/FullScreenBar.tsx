import type { ReactNode } from "react"

/**
 * The buttons over a screen that fills this one. They wait above the upper edge, in its middle, where a computer has
 * least: only a handle is seen, until the mouse goes there.
 */
export function FullScreenBar({ children }: { children: ReactNode }) {
  return (
    <div
      data-slot="full-screen-bar"
      role="group"
      aria-label="Remote control"
      className="absolute top-0 left-1/2 z-10 flex -translate-x-1/2 flex-col items-center"
    >
      <div className="flex gap-1.5 rounded-b-xl bg-popover p-1.5 shadow-lg **:data-[slot=button]:[--control:32px]">
        {children}
      </div>
      <span aria-hidden className="h-1.5 w-14 rounded-b-md bg-white/50 shadow-md" />
    </div>
  )
}
