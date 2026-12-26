import { useMutation } from "@tanstack/react-query"
import { TakeoverBar } from "@veynode/chat"
import type { Session } from "@veynode/protocol"

import { usePlace } from "../data/node"
import { nodeMutation } from "../data/queries"
import { useAppNavigator } from "../navigation"
import { offerNotices } from "./notices"

/**
 * What an agent asked the person to do by hand, there where they do it, with what gives it back. Nothing once it is
 * settled. `onSettled`: the person has said how it went.
 */
export function TakeoverNotice({ session, onSettled }: { session: Session; onSettled?: (() => void) | undefined }) {
  const place = usePlace(session.id)
  const { node, view } = place
  const navigator = useAppNavigator()
  const { mutate } = useMutation({
    ...nodeMutation("session/answer", node),
    onSuccess: () => {
      onSettled?.()
      // Who sits at the computer sees it there.
      if (!place.isHere) offerNotices(() => navigator.openOverlay("brave-push"))
    },
  })
  const { id: sessionId, takeover } = session
  if (!takeover) return null
  const { requestId, terminal, web, runs } = takeover
  const agent = view.agents.find(({ id }) => id === session.agent)?.name ?? session.agent ?? "The agent"
  return (
    <TakeoverBar
      key={requestId}
      takeover={takeover}
      agent={agent}
      // Short enough for one line of a phone, as it says what the agent gets to see.
      sees={
        terminal
          ? runs
            ? `${agent} goes on when it ends`
            : `${agent} can read this`
          : web
            ? `${agent} cannot see this page`
            : "Computer use is paused"
      }
      onHandBack={(done, note) =>
        mutate({ sessionId, requestId, answer: { kind: "handed_back", done, ...(note && { note }) } })
      }
    />
  )
}
