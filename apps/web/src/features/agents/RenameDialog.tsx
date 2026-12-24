import { useMutation } from "@tanstack/react-query"
import type { OverlayComponent } from "@veynode/navigation/react"
import { DialogHeader, DialogTitle } from "@veynode/ui"

import { usePlace } from "../../data/node"
import { nodeMutation } from "../../data/queries"
import { RenameForm } from "../../shell/RenameForm"
import { useSessionOf } from "../../shell/use-session-of"
import { SuggestTitle } from "./SuggestTitle"

/** Gives a session another title. */
export const RenameDialog: OverlayComponent = ({ overlay, close }) => {
  const { session, missing } = useSessionOf(overlay)
  const { node: there } = usePlace(session?.id ?? "")
  const renaming = useMutation({
    ...nodeMutation("session/rename", there),
    onSuccess: close,
  })
  return (
    <>
      <DialogHeader className="pr-10">
        <DialogTitle className="leading-normal">
          {session ? (session.agent === undefined ? "Rename terminal" : "Rename chat") : missing}
        </DialogTitle>
      </DialogHeader>
      {session && (
        <RenameForm
          label="Title"
          name={session.title}
          maxLength={200}
          busy={renaming.isPending}
          error={renaming.error}
          onRename={(title) => renaming.mutate({ sessionId: session.id, title })}
          onSame={close}
          inField={(field, write) => <SuggestTitle session={session} field={field} onTitle={write} />}
        />
      )}
    </>
  )
}
