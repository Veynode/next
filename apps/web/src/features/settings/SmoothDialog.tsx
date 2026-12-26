import type { OverlayComponent } from "@veynode/navigation/react"
import { DialogDescription, DialogHeader, DialogTitle } from "@veynode/ui"

import { PictureSteps, type Step } from "../../shell/PictureSteps"

/** In the words of iOS 27. No page can ask for this, nor see whether it is so. */
const STEPS: Step[] = [
  ["settings-apps", "Open the Settings app and press Apps", "It is near the end."],
  ["settings-safari", "Press Safari"],
  ["settings-advanced", "Press Advanced", "At the very end."],
  ["settings-flags", "Press Feature Flags", "At the very end."],
  ["settings-60fps", "Switch off Prefer Page Rendering Updates near 60fps", "The list is by name: look under P."],
  ["icon", "Close Veynode and open it again", "Swipe it away in the app switcher first."],
]

/** How an iPhone or iPad draws Veynode at 120 frames a second. */
export const SmoothDialog: OverlayComponent = () => (
  <>
    <DialogHeader>
      <DialogTitle>120 frames a second</DialogTitle>
      <DialogDescription>
        Safari holds web pages to about 60. On an iPhone or iPad with ProMotion you can lift that, for all web pages. It
        may use more battery. From the Home Screen it needs iOS 26 or later.
      </DialogDescription>
    </DialogHeader>
    <PictureSteps steps={STEPS} />
    <p className="text-sm text-muted-foreground">Low Power Mode holds the screen to 60 all the same.</p>
  </>
)
