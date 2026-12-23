import type { OverlayComponent } from "@veynode/navigation/react"
import type { Session } from "@veynode/protocol"
import { Button, DialogHeader, DialogSubject, DialogTitle } from "@veynode/ui"
import { useState } from "react"

import { useSessionOf } from "../../shell/use-session-of"
import { SessionIcon } from "../agents/SessionIcon"
import { useWhere } from "../agents/folder-name"
import { useAnswer } from "./use-answer"

/** All of a command that a chat waits to run, where a row has no room for it, and the answer to it. */
export const AnswerDialog: OverlayComponent = ({ overlay, close }) => {
  const { session, missing } = useSessionOf(overlay)
  if (session) return <Question session={session} close={close} />
  return (
    <DialogHeader className="pr-10">
      <DialogTitle className="leading-normal">{missing}</DialogTitle>
    </DialogHeader>
  )
}

function Question({ session, close }: { session: Session; close: () => void }) {
  const where = useWhere()(session)
  const { give } = useAnswer(session)
  // Not the next one it asks: nobody says yes to what has just come up under their finger.
  const [asked] = useState(session.asking)
  const isOpen = asked?.command !== undefined && session.asking?.requestId === asked.requestId
  const button = (name: string, isAllowed: boolean) => (
    <Button
      size="lg"
      variant={isAllowed ? "default" : "outline"}
      disabled={!isOpen}
      onClick={(press) => {
        give(press, isAllowed)
        close()
      }}
    >
      {name}
    </Button>
  )
  return (
    <>
      <DialogSubject icon={<SessionIcon session={session} size={28} />} name={session.title} place={where} />
      <code className="rounded-md bg-(--surface) px-3 py-2.5 font-mono text-sm wrap-anywhere whitespace-pre-wrap">
        {asked?.command ? asked.text : "This was answered already"}
      </code>
      <div className="grid grid-cols-2 gap-2">
        {button("Deny", false)}
        {button("Allow", true)}
      </div>
    </>
  )
}
