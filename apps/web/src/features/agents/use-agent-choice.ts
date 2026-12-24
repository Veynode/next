import { useMutation } from "@tanstack/react-query"
import type { Session } from "@veynode/protocol"

import { usePlace } from "../../data/node"
import { nodeMutation } from "../../data/queries"

/**
 * The agents of its computer that a chat can go on with. Undefined where there is nothing to choose: with one agent only,
 * in a terminal, and in a side chat, which has the agent of its chat.
 */
export function useAgentChoice(session: Session | undefined) {
  const { node, view } = usePlace(session?.id ?? "")
  const change = useMutation(nodeMutation("session/agent", node))
  if (session?.agent === undefined || session.parentSessionId !== undefined) return undefined
  const { id: sessionId, agent, status } = session
  const { agents } = view
  if (!agents.some(({ id }) => id !== agent)) return undefined
  return {
    agents,
    // It may not be installed any more.
    agent: agents.find(({ id }) => id === agent) ?? { id: agent, name: agent },
    /** What it is at has to end first. */
    isBusy: status !== "idle",
    choose: (id: string) => {
      if (id !== agent) change.mutate({ sessionId, agent: id })
    },
  }
}
