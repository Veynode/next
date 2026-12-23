import { useMutation } from "@tanstack/react-query"
import type { OverlayComponent } from "@veynode/navigation/react"
import { DialogHeader, DialogTitle } from "@veynode/ui"

import { useNodes } from "../../data/node"
import { placeKey } from "../../data/nodes"
import { nodeMutation } from "../../data/queries"
import { RenameForm } from "../../shell/RenameForm"

/** Gives a computer another name. It keeps that itself, so it is the same on every device. */
export const ComputerNameDialog: OverlayComponent = ({ overlay, close }) => {
  const place = useNodes().places.find((one) => placeKey(one) === overlay.param)
  const renaming = useMutation({
    ...nodeMutation("config/set", place?.node),
    onSuccess: close,
  })
  const usual = place?.view.name
  return (
    <>
      <DialogHeader className="pr-10">
        <DialogTitle className="leading-normal">
          {place ? "Rename computer" : "This computer is not in Settings any more"}
        </DialogTitle>
      </DialogHeader>
      {place && (
        <RenameForm
          label="Name"
          name={place.name}
          usual={usual}
          maxLength={100}
          busy={renaming.isPending}
          error={renaming.error}
          onRename={(name) => renaming.mutate({ name: name === usual ? null : name })}
          onSame={close}
        />
      )}
    </>
  )
}
