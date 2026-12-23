import { CatchBoundary } from "@tanstack/react-router"
import { OverlayHost, type OverlayRenderProps, useStackState } from "@veynode/navigation/react"
import { Button, Dialog, DialogContent, DialogHeader, DialogTitle } from "@veynode/ui"
import { useEffect, useLayoutEffect, useState } from "react"

/** The overlays in the address (`?sheet=`), each in the design system's dialog: a drawer on a phone, a window on a wide screen. */
export function Overlays() {
  // Those the page was loaded with are just there. One that is opened comes in, also when it is one of those again:
  // it has the same key then, but is another object.
  const { overlays } = useStackState()
  const [first] = useState(overlays)
  // Of several it was loaded with, the upper ones wait for the lowest: there at once, each hides the others from a
  // screen reader, itself included.
  const [settled, setSettled] = useState(overlays.length < 2)
  useEffect(() => {
    const timer = setTimeout(() => setSettled(true))
    return () => clearTimeout(timer)
  }, [])
  // Escape is the dialog's own.
  return (
    <OverlayHost
      closeOnEscape={false}
      render={(props) =>
        (settled || props.overlay.index === 0) && <Frame {...props} there={first.includes(props.overlay)} />
      }
    />
  )
}

/** In place of what a dialog shows when that threw. It can still be closed, and the page under it goes on. */
function DialogError({ reset }: { reset: () => void }) {
  return (
    <>
      <DialogHeader className="pr-10">
        <DialogTitle className="leading-normal">This dialog stopped working</DialogTitle>
      </DialogHeader>
      <Button size="lg" onClick={reset}>
        Try again
      </Button>
    </>
  )
}

function Frame({ overlay, content, top, closing, close, onGone, there }: OverlayRenderProps & { there: boolean }) {
  // To Base UI a dialog that mounts open was always open, and does not move. So it opens right after, before it is drawn.
  const [open, setOpen] = useState(there)
  useLayoutEffect(() => setOpen(!closing), [closing, top])
  const [hasLeft, setHasLeft] = useState(false)
  useEffect(() => {
    if (closing && hasLeft) onGone()
  }, [closing, hasLeft, onGone])
  return (
    <Dialog
      open={open && !closing}
      onOpenChange={(to) => {
        // To a dialog, a tap in the one above it is a tap outside. Only the top one closes.
        if (to || !top) return
        // At once: the address goes back a moment later, and a drawer let go of that is still open by then comes back up.
        setOpen(false)
        close()
      }}
      onOpenChangeComplete={(is) => setHasLeft(!is)}
    >
      {/* The host gives the focus back. */}
      <DialogContent finalFocus={false}>
        <CatchBoundary getResetKey={() => overlay.key} errorComponent={DialogError}>
          {content}
        </CatchBoundary>
      </DialogContent>
    </Dialog>
  )
}
