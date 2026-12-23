import type { OverlayComponent } from "@veynode/navigation/react"
import { Button, DialogAnswers, DialogDescription, DialogHeader, DialogTitle } from "@veynode/ui"

import { nodes } from "../../data/node"
import { isSession, useAppNavigator } from "../../navigation"
import { connected } from "../../shell/connected"
import { takeAway } from "../../shell/take-away"
import { useSessionOf } from "../../shell/use-session-of"

/** Asks before a session is deleted. */
export const DeleteDialog: OverlayComponent = ({ overlay, close }) => {
  const navigator = useAppNavigator()
  const { session, missing } = useSessionOf(overlay)
  if (!session)
    return (
      <DialogHeader className="pr-10">
        <DialogTitle className="leading-normal">{missing}</DialogTitle>
      </DialogHeader>
    )
  const { id, title } = session
  const remove = () => {
    const { node: there } = nodes.of(id)
    if (!connected(there)) return
    close()
    const page = navigator.getState().stack.find((entry) => isSession(entry) && entry.params.sessionId === id)
    if (page) navigator.up({ from: page })
    takeAway("session", id, title, there)
  }
  return (
    <>
      <DialogHeader>
        <DialogTitle className="line-clamp-2 leading-normal wrap-anywhere">Delete “{title}”?</DialogTitle>
        <DialogDescription>Anything running in it stops.</DialogDescription>
      </DialogHeader>
      <DialogAnswers>
        <Button variant="destructive" size="lg" onClick={remove}>
          Delete
        </Button>
      </DialogAnswers>
    </>
  )
}
