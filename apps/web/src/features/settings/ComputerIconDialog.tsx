import { useMutation } from "@tanstack/react-query"
import type { OverlayComponent } from "@veynode/navigation/react"
import { DialogHeader, DialogSubject, DialogTitle } from "@veynode/ui"

import { useNodes } from "../../data/node"
import { placeKey } from "../../data/nodes"
import { nodeMutation } from "../../data/queries"
import { ComputerIcon, usualComputer } from "../../shell/ComputerIcon"
import { COMPUTERS, IconChoice } from "../agents/IconChoice"

/** A computer's icon, to choose. The computer keeps it itself, so it is the same on every device. */
export const ComputerIconDialog: OverlayComponent = ({ overlay }) => {
  const place = useNodes().places.find((one) => placeKey(one) === overlay.param)
  const set = useMutation(nodeMutation("config/set", place?.node))
  if (!place)
    return (
      <DialogHeader className="pr-10">
        <DialogTitle className="leading-normal">This computer is not in Settings any more</DialogTitle>
      </DialogHeader>
    )
  return (
    <>
      <DialogSubject icon={<ComputerIcon place={place} size={32} />} name={place.name} />
      {/* The new one comes back from the node, to every page. */}
      <IconChoice
        icon={place.view.config.icon}
        kinds={COMPUTERS}
        usual={usualComputer(place)}
        usualVaries
        onChoose={(icon) => set.mutate({ icon })}
      />
    </>
  )
}
