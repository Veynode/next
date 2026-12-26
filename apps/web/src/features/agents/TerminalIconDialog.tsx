import { useMutation } from "@tanstack/react-query"
import type { OverlayComponent } from "@veynode/navigation/react"
import { DialogSubject } from "@veynode/ui"

import { usePlace } from "../../data/node"
import { nodeMutation } from "../../data/queries"
import { Missing } from "../../shell/Missing"
import { useSessionOf } from "../../shell/use-session-of"
import { useWhere } from "./folder-name"
import { IconChoice } from "../../shell/IconChoice"
import { SessionIcon } from "./SessionIcon"

/** The icon of a session that is a terminal, to choose. */
export const TerminalIconDialog: OverlayComponent = ({ overlay }) => {
  const { session, missing } = useSessionOf(overlay)
  const where = useWhere()
  const paint = useMutation(nodeMutation("session/icon", usePlace(session?.id ?? "").node))
  if (!session) return <Missing>{missing}</Missing>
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
