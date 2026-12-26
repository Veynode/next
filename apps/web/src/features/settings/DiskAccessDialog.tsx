import { useMutation, useQuery } from "@tanstack/react-query"
import type { OverlayComponent } from "@veynode/navigation/react"
import { Button, DialogAnswers, DialogDescription, DialogHeader, DialogTitle } from "@veynode/ui"

import type { Place } from "../../data/nodes"
import { nodeMutation } from "../../data/queries"
import { Missing } from "../../shell/Missing"
import { usePlaceOf } from "../../shell/use-place-of"
import { diskQuery } from "./queries"

/** Whether the agents and terminals of a Mac get at every file, so that macOS does not ask for one folder after the other. */
export const DiskAccessDialog: OverlayComponent = ({ overlay }) => {
  const { place, missing } = usePlaceOf(overlay.param)
  return place ? <OfMac place={place} /> : <Missing>{missing}</Missing>
}

function OfMac({ place }: { place: Place }) {
  const { data: access } = useQuery(diskQuery(place))
  const open = useMutation(nodeMutation("disk/settings", place.node))
  return (
    <>
      <DialogHeader>
        <DialogTitle className="line-clamp-2 wrap-anywhere">Full Disk Access on {place.name}</DialogTitle>
        <DialogDescription>
          Without it, macOS asks before agents and terminals use your desktop, documents, downloads or an external disk.
          With it, every agent there can read all your files, your mail and messages too.
        </DialogDescription>
      </DialogHeader>
      {access?.state === "missing" && (
        <DialogAnswers>
          <Button size="lg" busy={open.isPending} onClick={() => open.mutate({})}>
            Open settings
          </Button>
        </DialogAnswers>
      )}
      {access?.state === "restart" && <p className="text-sm">It is on after a restart of Veynode there: vn restart</p>}
      {access?.state === "allowed" && (
        <p className="text-sm">It is on. Turn it off there in System Settings, Privacy &amp; Security.</p>
      )}
    </>
  )
}
