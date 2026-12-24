import { useMutation } from "@tanstack/react-query"
import { TakeoverBar } from "@veynode/chat"
import type { Session } from "@veynode/protocol"

import { usePlace } from "../data/node"
import { nodeMutation } from "../data/queries"
import { knowsNotices, offerNotices } from "./notices"

/**
 * What an agent asked the person to do by hand, there where they do it, with what gives it back. Nothing once it is
 * settled. `onSettled`: the person has said how it went.
 */
export function TakeoverNotice({
  session,
  className = "",
  onSettled,
}: {
  session: Session
  className?: string
  onSettled?: (() => void) | undefined
}) {
  const place = usePlace(session.id)
  const { node, view } = place
  const { mutate } = useMutation({
    ...nodeMutation("session/answer", node),
    onSuccess: () => {
      onSettled?.()
      // Who sits at the computer sees it there.
      if (!place.isHere && knowsNotices(place)) offerNotices()
    },
  })
  const { id: sessionId, takeover } = session
  if (!takeover) return null
  const { requestId, terminal, web, runs } = takeover
  const agent = view.agents.find(({ id }) => id === session.agent)?.name ?? session.agent ?? "The agent"
  return (
    <div className={className}>
      <TakeoverBar
        key={requestId}
        takeover={takeover}
        agent={agent}
        sees={
          terminal
            ? runs
              ? `${agent} goes on when this has ended, or when you press Done`
              : `${agent} can read what is printed here`
            : web
              ? `${agent} does not see this page until you are done`
              : "Computer use is paused until you are done"
        }
        onHandBack={(done, note) =>
          mutate({ sessionId, requestId, answer: { kind: "handed_back", done, ...(note && { note }) } })
        }
      />
    </div>
  )
}
