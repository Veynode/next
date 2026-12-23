import type { Session } from "@veynode/protocol"
import { Link, useMode } from "@veynode/navigation/react"
import { Button } from "@veynode/ui"
import { CheckIcon } from "lucide-react"
import { useLayoutEffect, useRef, useState } from "react"

import { nodes } from "../../data/node"
import { useAppNavigator } from "../../navigation"
import { SessionIcon } from "../agents/SessionIcon"
import { StatusMark } from "../agents/StatusMark"
import { useWhere } from "../agents/folder-name"
import { whenOf } from "../agents/when"
import { useLinkFromOverview } from "./session-link"
import { useAnswer, useAnswered } from "./use-answer"

const MINUTE = 60_000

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
  const linkTo = useLinkFromOverview()
  const answered = useAnswered(session)
  const { id, agent, title, status, asking, said, updatedAt } = session
  const waits = status === "waiting"
  const { ref, isCut } = useCut(asking?.text)
  return (
    <li data-slot="overview-chat" data-status={status}>
      <span data-part="icon">
        <SessionIcon session={session} size={28} />
      </span>
      <Link
        to={linkTo(id)}
        prepare={agent !== undefined}
        data-part="title"
        onPointerDown={() => void nodes.of(id).node.readAhead(id)}
      >
        {title}
      </Link>
      <span data-part="state">
        {status !== "idle" && <StatusMark status={status} />}
        {waits ? waitedText(now - (asking?.at ?? updatedAt)) : status === "idle" && whenOf(updatedAt)}
      </span>
      <span data-part="where">{useWhere()(session)}</span>
      <span ref={ref} data-part="words" data-command={(waits && asking?.command !== undefined) || undefined}>
        {waits ? asking?.text : said}
      </span>
      {waits ? (
        <Answers session={session} isCut={isCut} />
      ) : (
        hasAsked &&
        answered && (
          <span data-part="answered">
            <CheckIcon />
            {answered.isAllowed ? "Allowed" : "Denied"}
          </span>
        )
      )}
    </li>
  )
}

/** On a phone one button has room beside the title. `isCut`: the question cannot be read to its end here. */
function Answers({ session, isCut }: { session: Session; isCut: boolean }) {
  const phone = useMode() === "stack"
  const navigator = useAppNavigator()
  const linkTo = useLinkFromOverview()
  const { give, isGiven } = useAnswer(session)
  const { id, title, asking } = session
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
      {!asking?.command ? (
        <Button size="sm" aria-label={`Answer: ${title}`} nativeButton={false} render={<Link to={linkTo(id)} />}>
          Answer
        </Button>
      ) : phone || isCut ? (
        // Nobody says yes to what they do not see.
        <Button
          size="sm"
          aria-label={`Review: ${title}`}
          onClick={() => navigator.openOverlay("answer", { param: id })}
        >
          Review
        </Button>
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
