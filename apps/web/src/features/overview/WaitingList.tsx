import { useMutation } from "@tanstack/react-query"
import { Link } from "@veynode/navigation/react"
import type { Asking, Session } from "@veynode/protocol"
import { Button } from "@veynode/ui"
import { type MouseEvent, useEffect, useRef, useState } from "react"

import { nodes, usePlace } from "../../data/node"
import { nodeMutation } from "../../data/queries"
import { SessionWhere } from "../agents/SessionWhere"
import { StatusMark } from "../agents/StatusMark"
import { useLinkFromOverview } from "./session-link"

const MINUTE = 60_000
/** The second press of a double click is not an answer to what has come up under it. */
const TWICE_MS = 600

const since = ({ asking, updatedAt }: Session) => asking?.at ?? updatedAt

/** Whether a press on an answer is one of its own. */
type IsMeant = (press: MouseEvent) => boolean

/** What waits for the person, the longest wait first: what comes later moves nothing under their finger. */
export function WaitingList({ sessions }: { sessions: Session[] }) {
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), MINUTE)
    return () => clearInterval(timer)
  }, [])
  const last = useRef(-TWICE_MS)
  const isMeant: IsMeant = ({ timeStamp }) => {
    if (timeStamp - last.current < TWICE_MS) return false
    last.current = timeStamp
    return true
  }
  return (
    <ul className="flex flex-col gap-1.5">
      {sessions
        .toSorted((a, b) => since(a) - since(b))
        .map((session) => (
          <WaitingCard key={session.id} session={session} waited={waitedText(now - since(session))} isMeant={isMeant} />
        ))}
    </ul>
  )
}

/** All of it leads to the chat; what can be settled from here has its buttons. */
function WaitingCard({ session, waited, isMeant }: { session: Session; waited: string; isMeant: IsMeant }) {
  const linkTo = useLinkFromOverview()
  const { id, title, asking } = session
  return (
    <li className="relative flex flex-wrap items-center gap-x-4 gap-y-3 rounded-2xl bg-muted p-3 text-sm max-md:text-base">
      <div className="flex min-w-0 flex-[1_1_16rem] gap-2 max-md:gap-3">
        <span className="mt-0.5 grid flex-none justify-items-center max-md:mt-1 max-md:w-7">
          <StatusMark status="waiting" />
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <Link
            to={linkTo(id)}
            prepare
            className="truncate font-medium outline-none max-md:text-base after:absolute after:inset-0 after:rounded-2xl"
            onPointerDown={() => void nodes.of(id).node.readAhead(id)}
          >
            {title}
          </Link>
          {asking?.command ? (
            // All of it, for it can be allowed here.
            <code className="font-mono text-sm wrap-anywhere whitespace-pre-wrap">{asking.text}</code>
          ) : (
            asking && <p className="line-clamp-3 wrap-anywhere">{asking.text}</p>
          )}
          <div className="flex min-w-0 items-center gap-3 text-xs text-muted-foreground max-md:text-sm">
            <SessionWhere session={session} />
            <span className="flex-none">{waited}</span>
          </div>
        </div>
      </div>
      {asking?.command && (
        <Answers key={asking.requestId} session={session} asking={asking} command={asking.command} isMeant={isMeant} />
      )}
    </li>
  )
}

type AnswersProps = {
  session: Session
  asking: Asking
  command: NonNullable<Asking["command"]>
  isMeant: IsMeant
}

function Answers({ session, asking, command, isMeant }: AnswersProps) {
  // That it was answered is in the session itself, which the node sends.
  const answer = useMutation(nodeMutation("session/answer", usePlace(session.id).node))
  const button = (name: string, optionId: string, variant: "default" | "outline") => (
    <Button
      variant={variant}
      className="max-md:flex-1 max-md:text-base"
      aria-label={`${name}: ${session.title}`}
      disabled={answer.isPending || answer.isSuccess}
      onClick={(press) => {
        if (!isMeant(press)) return
        answer.mutate({ sessionId: session.id, requestId: asking.requestId, answer: { kind: "option", optionId } })
      }}
    >
      {name}
    </Button>
  )
  return (
    <div className="relative flex flex-none gap-2 max-md:w-full">
      {button("Deny", command.reject, "outline")}
      {button("Allow", command.allow, "default")}
    </div>
  )
}

/** The clocks of two computers may differ a little. */
function waitedText(ms: number): string {
  const minutes = Math.floor(ms / MINUTE)
  if (minutes < 1) return "Just now"
  if (minutes < 60) return `Waiting ${minutes} min`
  const hours = Math.floor(minutes / 60)
  return hours < 24 ? `Waiting ${hours} h` : `Waiting ${Math.floor(hours / 24)} d`
}
