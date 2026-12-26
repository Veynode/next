import { useMutation } from "@tanstack/react-query"
import type { OverlayComponent } from "@veynode/navigation/react"
import { Button, DialogDescription, DialogHeader, DialogTitle, toast, useCopy } from "@veynode/ui"
import { useAtom } from "jotai"

import { allowNotices, noticesAtom } from "../../shell/notices"
import { PictureSteps, type Step } from "../../shell/PictureSteps"

const PAGE = "brave://settings/privacy"

const SWITCH_ON: Step = [undefined, "Switch on “Use Google services for push messaging”"]
const RESTART: Step = [undefined, "Restart Brave", "Then come back here and try again."]

/** Brave comes with its push service off, and lets no page open its settings: the person goes there by hand. */
export const BravePushDialog: OverlayComponent = ({ close }) => {
  const [wanted, setWanted] = useAtom(noticesAtom)
  const [copied, copy] = useCopy(`Could not copy. Type ${PAGE} instead`)
  const again = useMutation({
    networkMode: "always",
    mutationFn: allowNotices,
    onSuccess: () => {
      toast.clearErrors()
      if (wanted === "off") setWanted("all")
      close()
    },
  })
  // Its settings have no address there.
  const isPhone = /\bAndroid\b/.test(navigator.userAgent)
  const open: Step = isPhone
    ? [undefined, "Open Brave's settings", "The switch is with those for privacy."]
    : [undefined, "Open a new tab with this address", PAGE]
  return (
    <>
      <DialogHeader>
        <DialogTitle>Let Brave get notifications</DialogTitle>
        <DialogDescription>
          Brave has its push service switched off. Without it, nothing reaches you while Veynode is closed.
        </DialogDescription>
      </DialogHeader>
      <PictureSteps steps={[open, SWITCH_ON, RESTART]} />
      <div className={isPhone ? "grid" : "grid grid-cols-2 gap-2"}>
        {!isPhone && (
          <Button variant="outline" size="lg" onClick={() => void copy(PAGE)}>
            {copied ? "Copied" : "Copy address"}
          </Button>
        )}
        <Button size="lg" busy={again.isPending} onClick={() => again.mutate()}>
          Try again
        </Button>
      </div>
    </>
  )
}
