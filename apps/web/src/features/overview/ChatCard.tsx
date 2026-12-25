import type { Session } from "@veynode/protocol"
import { Link } from "@veynode/navigation/react"
import { Button, whenOf } from "@veynode/ui"
import { CheckIcon } from "lucide-react"
import { useLayoutEffect, useRef, useState } from "react"

import { nodes } from "../../data/node"
import { AnswerButton } from "../agents/AnswerButton"
import { SessionIcon } from "../agents/SessionIcon"
import { StatusMark } from "../agents/StatusMark"
import { doingOf, markOf } from "../agents/folders"
import { useWhere } from "../agents/folder-name"
import { useSessionLink } from "../agents/session-link"
import { useAnswer, useAnswered } from "../agents/use-answer"
import { needsPerson } from "./stands"

const MINUTE = 60_000

/** The names of a card in the css: its place in the column, and itself. */
export const CARD = { row: "overview-row", chat: "overview-chat" }

type ChatCardProps = {
  session: Session
  now: number
  /** It stands among those that needed the person. */
  hasAsked: boolean
}

/**
 * A chat: a card in a column, or a row where there is one list. It is as high whatever it does, and what it says and
 * what can be done with it have their places: so nothing around it moves. All of it leads to the chat.
 */
export function ChatCard({ session, now, hasAsked }: ChatCardProps) {
  const to = useSessionLink()(session.id)
  const answered = useAnswered(session)
  const { id, agent, title, asking, said, failed, updatedAt } = session
  const status = doingOf(session)
  const mark = markOf(session)
  const waits = status === "waiting"
  const hasFailed = status === "idle" && failed === true
  const { ref, isCut } = useCut(asking?.text)
  const where = useWhere()(session)
  const words = waits ? asking?.text : said
  return (
    <div data-slot={CARD.row}>
      <div data-slot={CARD.chat} data-status={status} data-needs={needsPerson(session) || undefined}>
        <span data-part="icon">
          <SessionIcon session={session} size={28} />
        </span>
        <Link
          to={to}
          prepare={agent !== undefined}
          data-part="title"
          onPointerDown={() => void nodes.of(id).node.readAhead(id)}
        >
          {title}
        </Link>
        <span data-part="state">
          {mark && !hasFailed && <StatusMark mark={mark} />}
          {waits
            ? waitedText(now - (asking?.at ?? updatedAt))
            : status === "idle" && `${hasFailed ? "Failed · " : ""}${whenOf(updatedAt)}`}
        </span>
        <span data-part="where">{where}</span>
        <span
          ref={ref}
          data-part="words"
          data-after={where && words ? "" : undefined}
          data-command={(waits && asking?.command !== undefined) || undefined}
        >
          {words}
        </span>
        {waits ? (
          <Answers session={session} isCut={isCut} to={to} />
        ) : (
          hasAsked &&
          answered && (
            <span data-part="answered">
              <CheckIcon />
              {answered.isAllowed ? "Allowed" : "Denied"}
            </span>
          )
        )}
      </div>
    </div>
  )
}

/** `isCut`: the question cannot be read to its end here. */
function Answers({ session, isCut, to }: { session: Session; isCut: boolean; to: string }) {
  const { give, isGiven } = useAnswer(session)
  const { title, asking } = session
  const button = (name: string, isAllowed: boolean) => (
    <Button
      size="sm"
      variant={isAllowed ? "default" : "outline"}
      aria-label={`${name}: ${title}`}
      disabled={isGiven}
      onClick={(press) => give(press, isAllowed)}
    >
      {name}
    </Button>
  )
  return (
    <span data-part="answers">
      {!asking?.command || isCut ? (
        <AnswerButton session={session} to={to} />
      ) : (
        <>
          {button("Deny", false)}
          {button("Allow", true)}
        </>
      )}
    </span>
  )
}

/** Whether its element has no room for all of the text. */
function useCut(text: string | undefined) {
  const ref = useRef<HTMLSpanElement>(null)
  const [isCut, setCut] = useState(true)
  useLayoutEffect(() => {
    const element = ref.current
    if (!element || text === undefined) return
    const look = () =>
      setCut(element.scrollWidth > element.clientWidth || element.scrollHeight > element.clientHeight + 1)
    look()
    const watch = new ResizeObserver(look)
    watch.observe(element)
    return () => watch.disconnect()
  }, [text])
  return { ref, isCut }
}

/** The clocks of two computers may differ a little. */
function waitedText(ms: number): string {
  const minutes = Math.floor(ms / MINUTE)
  if (minutes < 1) return "now"
  if (minutes < 60) return `${minutes} min`
  const hours = Math.floor(minutes / 60)
  return hours < 24 ? `${hours} h` : `${Math.floor(hours / 24)} d`
}
