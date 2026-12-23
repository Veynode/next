import { useMutation } from "@tanstack/react-query"
import type { OverlayComponent } from "@veynode/navigation/react"
import { DialogHeader, DialogSubject, DialogTitle } from "@veynode/ui"

import { usePlace } from "../../data/node"
import { nodeMutation } from "../../data/queries"
import { useSessionOf } from "../../shell/use-session-of"
import { useWhere } from "./folder-name"
import { IconChoice } from "./IconChoice"
import { SessionIcon } from "./SessionIcon"

/** The icon of a session that is a terminal, to choose. */
export const TerminalIconDialog: OverlayComponent = ({ overlay }) => {
  const { session, missing } = useSessionOf(overlay)
  const where = useWhere()
  const paint = useMutation(nodeMutation("session/icon", usePlace(session?.id ?? "").node))
  if (!session)
    return (
      <DialogHeader className="pr-10">
        <DialogTitle className="leading-normal">{missing}</DialogTitle>
      </DialogHeader>
    )
  return (
    <>
      <DialogSubject icon={<SessionIcon session={session} size={32} />} name={session.title} place={where(session)} />
      {/* The new one comes back from the node, to every page. */}
      <IconChoice
        icon={session.icon}
        usual="terminal"
        onChoose={(icon) => paint.mutate({ sessionId: session.id, icon })}
      />
    </>
  )
}
