import type { OverlayComponent } from "@veynode/navigation/react"
import type { DesktopSystem } from "@veynode/protocol"
import { DialogHeader, DialogTitle } from "@veynode/ui"
import { useAtomValue } from "jotai"

import { openDesktopAtom } from "./shortcuts"

type Way = [does: string, how: string]

const WAYS: Way[] = [
  ["Move the pointer", "One finger. A fast one goes further"],
  ["Click", "Tap the picture where you want it, or tap the trackpad to click at the pointer"],
  ["Right click", "Tap with two fingers, or press Right click"],
  ["Scroll", "Two fingers, or hold the ball and push it"],
  ["Zoom", "Pinch"],
  ["Hold a key", "Keep the finger on it. A tap on ⌘, ctrl and the like holds it for the next key or click"],
]
const DRAG: Way = ["Drag", "Hold Click and move, tap and move at once, or use three fingers"]
/** What three fingers do depends on it. */
const OWN: Record<DesktopSystem, Way[]> = {
  mac: [
    ["Drag", "Hold Click and move, or tap and move at once"],
    ["All windows", "Three fingers up"],
    ["App windows", "Three fingers down"],
    ["Change space", "Three fingers left or right"],
  ],
  linux: [DRAG],
  windows: [DRAG],
}

/** What fingers do on another computer's screen. On its side a phone has no trackpad: there the picture is one. */
export const GuideDialog: OverlayComponent = () => {
  const system = useAtomValue(openDesktopAtom)?.system ?? "mac"
  return (
    <>
      <DialogHeader>
        <DialogTitle>How to use</DialogTitle>
      </DialogHeader>
      <div className="flex flex-col gap-5 text-sm">
        <dl className="divide-y">
          {[...WAYS, ...OWN[system]].map(([does, how]) => (
            <div key={does} className="flex gap-4 py-2.5">
              <dt className="w-32 flex-none font-medium">{does}</dt>
              <dd className="text-muted-foreground">{how}</dd>
            </div>
          ))}
        </dl>
        <p className="text-muted-foreground">
          A phone on its side has no room for the trackpad: there the picture is the trackpad, and a tap clicks at the
          pointer.
        </p>
      </div>
    </>
  )
}
