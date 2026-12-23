import { useMutation } from "@tanstack/react-query"
import type { OverlayComponent } from "@veynode/navigation/react"
import { DialogHeader, DialogSubject, DialogTitle } from "@veynode/ui"

import { usePlace } from "../../data/node"
import { nodeMutation } from "../../data/queries"
import { FolderIcon } from "../../shell/FolderIcon"
import { useSessionOf } from "../../shell/use-session-of"
import { folderName } from "./folder-name"
import { IconChoice } from "./IconChoice"

/** A folder's icon, to choose. The address names a session in the folder: a path in it would reach the web server. */
export const FolderDialog: OverlayComponent = ({ overlay }) => {
  const { session, missing } = useSessionOf(overlay)
  const place = usePlace(session?.id ?? "")
  const paint = useMutation(nodeMutation("folder/icon", place.node))
  const path = session?.cwd
  if (path === undefined)
    return (
      <DialogHeader className="pr-10">
        <DialogTitle className="leading-normal">{missing}</DialogTitle>
      </DialogHeader>
    )
  return (
    <>
      <DialogSubject icon={<FolderIcon place={place} path={path} size={32} />} name={folderName(path)} place={path} />
      {/* The new one comes back from the node, to every page. */}
      <IconChoice
        icon={place.view.folderIcons[path]}
        usual="folder"
        onChoose={(icon) => paint.mutate({ path, icon })}
      />
    </>
  )
}
