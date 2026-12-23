import type { OverlayComponent } from "@veynode/navigation/react"
import { Action, Actions, DialogHeader, DialogSubject, DialogTitle } from "@veynode/ui"
import { PinIcon, PinOffIcon } from "lucide-react"
import { useState } from "react"

import { useNodes } from "../../data/node"
import { placeKey } from "../../data/nodes"
import { ComputerIcon } from "../../shell/ComputerIcon"
import { usePinnedDesktop } from "../../shell/pinned-desktops"

/** What can be done with the row of a computer's screen, on a phone. */
export const PinnedDesktopDialog: OverlayComponent = ({ overlay, close }) => {
  const key = overlay.param ?? ""
  const { places } = useNodes()
  const place = places.find((one) => placeKey(one) === key)
  const pin = usePinnedDesktop(key)
  // What it said when it was pressed, until it is gone.
  const [{ isPinned, label }] = useState(pin)
  if (!place)
    return (
      <DialogHeader className="pr-10">
        <DialogTitle className="leading-normal">
          {places[0]?.view.status === "online" ? "This computer is not in Settings any more" : "Not connected"}
        </DialogTitle>
      </DialogHeader>
    )
  return (
    <>
      <DialogSubject icon={<ComputerIcon place={place} size={32} />} name={place.name} place="Desktop" />
      <Actions>
        <Action
          icon={isPinned ? <PinOffIcon /> : <PinIcon />}
          name={label}
          onClick={() => {
            pin.toggle()
            close()
          }}
        />
      </Actions>
    </>
  )
}
