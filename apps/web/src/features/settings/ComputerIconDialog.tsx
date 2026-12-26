import { useMutation } from "@tanstack/react-query"
import type { OverlayComponent } from "@veynode/navigation/react"
import { DialogSubject } from "@veynode/ui"

import { nodeMutation } from "../../data/queries"
import { ComputerIcon, usualComputer } from "../../shell/ComputerIcon"
import { COMPUTERS, IconChoice } from "../../shell/IconChoice"
import { Missing } from "../../shell/Missing"
import { usePlaceOf } from "../../shell/use-place-of"

/** A computer's icon, to choose. The computer keeps it itself, so it is the same on every device. */
export const ComputerIconDialog: OverlayComponent = ({ overlay }) => {
  const { place, missing } = usePlaceOf(overlay.param)
  const set = useMutation(nodeMutation("config/set", place?.node))
  if (!place) return <Missing>{missing}</Missing>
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
