import { useMutation } from "@tanstack/react-query"
import type { OverlayComponent } from "@veynode/navigation/react"

import { usePlace } from "../../data/node"
import { nodeMutation } from "../../data/queries"
import { Missing } from "../../shell/Missing"
import { useSessionOf } from "../../shell/use-session-of"
import { FolderChoices } from "./FolderPicker"

const RECENT = 5

/** One more folder for the agent of a chat to work in. */
export const AddFolderDialog: OverlayComponent = ({ overlay, close }) => {
  const { session, missing } = useSessionOf(overlay)
  const place = usePlace(overlay.param ?? "")
  const { mutate, isPending } = useMutation({ ...nodeMutation("session/folders", place.node), onSuccess: close })
  if (!session) return <Missing>{missing}</Missing>
  const { id: sessionId, cwd, folders = [] } = session
  const used = place.view.sessions.flatMap((one) => (one.noFolder ? [] : [one.cwd]))
  const recent = [...new Set(used)].filter((path) => path !== cwd && !folders.includes(path)).slice(0, RECENT)
  const choose = (path?: string) => {
    if (path === undefined || isPending) return
    if (path === cwd || folders.includes(path)) return close()
    mutate({ sessionId, folders: [...folders, path] })
  }
  return (
    // As high in every folder: what a finger is about to press stays where it is.
    <div className="grid h-[32rem] max-h-full grid-rows-[auto_minmax(0,1fr)_auto] gap-4">
      <FolderChoices place={place} value={undefined} recent={recent} onChoose={choose} title="Add a folder" />
    </div>
  )
}
