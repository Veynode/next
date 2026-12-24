import { useMutation } from "@tanstack/react-query"
import { type OverlayComponent, useMode } from "@veynode/navigation/react"
import { Action, Actions, DialogHeader, DialogSubject, DialogTitle } from "@veynode/ui"
import { SquarePenIcon } from "lucide-react"

import { usePlace } from "../../data/node"
import { nodeMutation } from "../../data/queries"
import { useAppNavigator } from "../../navigation"
import { FolderIcon } from "../../shell/FolderIcon"
import { NEW_CHAT_HERE, startIn } from "../../shell/new-chat"
import { useSessionOf } from "../../shell/use-session-of"
import { folderName } from "./folder-name"
import { IconChoice } from "./IconChoice"

/**
 * A folder's icon, to choose, and on a phone the rest of its menu. The address names a session in the folder: a path in
 * it would reach the web server.
 */
export const FolderDialog: OverlayComponent = ({ overlay }) => {
  const { session, missing } = useSessionOf(overlay)
  const place = usePlace(session?.id ?? "")
  const paint = useMutation(nodeMutation("folder/icon", place.node))
  const navigator = useAppNavigator()
  const phone = useMode() === "stack"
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
      {phone && (
        <Actions>
          <Action
            icon={<SquarePenIcon />}
            name={NEW_CHAT_HERE}
            disabled={place.view.status !== "online"}
            onClick={() => startIn(navigator, place, path)}
          />
        </Actions>
      )}
      {/* The new one comes back from the node, to every page. */}
      <IconChoice
        icon={place.view.folderIcons[path]}
        usual="folder"
        onChoose={(icon) => paint.mutate({ path, icon })}
      />
    </>
  )
}
