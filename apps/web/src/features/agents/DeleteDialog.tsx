import type { OverlayComponent } from "@veynode/navigation/react"
import { Button, DialogAnswers, DialogDescription, DialogHeader, DialogTitle } from "@veynode/ui"

import { nodes } from "../../data/node"
import { connected } from "../../shell/connected"
import { takeAway } from "../../shell/take-away"
import { useSessionOf } from "../../shell/use-session-of"
import { useLeaveSession } from "./session-link"

/** Asks before a session is deleted. */
export const DeleteDialog: OverlayComponent = ({ overlay, close }) => {
  const leave = useLeaveSession()
  const { session, missing } = useSessionOf(overlay)
  if (!session)
    return (
      <DialogHeader className="pr-10">
        <DialogTitle className="leading-normal">{missing}</DialogTitle>
      </DialogHeader>
    )
  const { id, title, agent } = session
  const remove = () => {
    const { node: there } = nodes.of(id)
    if (!connected(there)) return
    close()
    leave(id)
    takeAway("session", id, title, there)
  }
  return (
    <>
      <DialogHeader>
        <DialogTitle className="line-clamp-2 leading-normal wrap-anywhere">Delete “{title}”?</DialogTitle>
        <DialogDescription>
          Anything running in it stops.{agent !== undefined && " The agent may keep its own copy."}
        </DialogDescription>
      </DialogHeader>
      <DialogAnswers>
        <Button variant="destructive" size="lg" onClick={remove}>
          Delete
        </Button>
      </DialogAnswers>
    </>
  )
}
