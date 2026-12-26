import type { OverlayComponent } from "@veynode/navigation/react"
import { DialogDescription, DialogHeader, DialogTitle } from "@veynode/ui"

import { PictureSteps, type Step } from "../../shell/PictureSteps"
import { type FrameRate, useFrameRate } from "./frame-rate"

/** In the words of iOS 27. No page can ask for this, or read the switch: it only sees how often it is drawn. */
const STEPS: Step[] = [
  ["settings-apps", "Open the Settings app and press Apps", "It is near the end."],
  ["settings-safari", "Press Safari"],
  ["settings-advanced", "Press Advanced", "At the very end."],
  ["settings-flags", "Press Feature Flags", "At the very end."],
  ["settings-60fps", "Switch off Prefer Page Rendering Updates near 60fps", "The list is by name: look under P."],
  ["icon", "Close Veynode and open it again", "Swipe it away in the app switcher first."],
]

/** What is measured, and not why: at 60 the switch may be on, or the screen can do no more. */
const NOW: Record<FrameRate, string> = {
  smooth: "Veynode is at about 120 frames a second here.",
  usual: "Now: about 60 frames a second.",
  slow: "Now: below 60. Low Power Mode may be on, or the device is busy.",
}

/** How an iPhone or iPad draws Veynode at 120 frames a second, and whether it does. */
export const SmoothDialog: OverlayComponent = () => {
  const rate = useFrameRate()
  const now = (
    <p role="status" className="text-center font-medium">
      {rate ? NOW[rate] : "Measuring…"}
    </p>
  )
  if (rate === "smooth")
    return (
      <>
        <DialogHeader>
          <DialogTitle>120 frames a second</DialogTitle>
          <DialogDescription role="status">{NOW.smooth}</DialogDescription>
        </DialogHeader>
        <p className="text-center text-sm text-muted-foreground">
          To save battery, go back to 60: in Settings, Apps, Safari, Advanced, Feature Flags, switch on Prefer Page
          Rendering Updates near 60fps.
        </p>
      </>
    )
  return (
    <>
      <DialogHeader>
        <DialogTitle>120 frames a second</DialogTitle>
        <DialogDescription>
          Safari holds web pages to about 60. On an iPhone or iPad with ProMotion you can lift that, for all web pages.
          It may use more battery. From the Home Screen it needs iOS 26 or later.
        </DialogDescription>
      </DialogHeader>
      {now}
      <PictureSteps steps={STEPS} />
      <p className="text-sm text-muted-foreground">
        Still about 60 after that? Low Power Mode holds the screen to it, and so does Limit Frame Rate in Accessibility,
        Motion.
      </p>
    </>
  )
}
