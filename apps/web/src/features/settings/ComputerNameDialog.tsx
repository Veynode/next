import { useMutation } from "@tanstack/react-query"
import type { OverlayComponent } from "@veynode/navigation/react"
import { DialogHeader, DialogTitle } from "@veynode/ui"

import { nodeMutation } from "../../data/queries"
import { Missing } from "../../shell/Missing"
import { RenameForm } from "../../shell/RenameForm"
import { usePlaceOf } from "../../shell/use-place-of"

/** Gives a computer another name. It keeps that itself, so it is the same on every device. */
export const ComputerNameDialog: OverlayComponent = ({ overlay, close }) => {
  const { place, missing } = usePlaceOf(overlay.param)
  const renaming = useMutation({
    ...nodeMutation("config/set", place?.node),
    onSuccess: close,
  })
  if (!place) return <Missing>{missing}</Missing>
  const usual = place.view.name
  return (
    <>
      <DialogHeader>
        <DialogTitle>Rename computer</DialogTitle>
      </DialogHeader>
      <RenameForm
        label="Name"
        name={place.view.config.name ?? usual}
        usual={usual}
        maxLength={100}
        busy={renaming.isPending}
        error={renaming.error}
        onRename={(name) => renaming.mutate({ name: name === usual ? null : name })}
        onSame={close}
      />
    </>
  )
}
