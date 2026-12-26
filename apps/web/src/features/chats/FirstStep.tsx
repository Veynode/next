import { useQuery } from "@tanstack/react-query"
import type { AgentInfo } from "@veynode/protocol"
import { Button } from "@veynode/ui"

import type { Place } from "../../data/nodes"
import { agentsQuery, useAgentSignIn, useAgentUpdate } from "../../shell/agent-sign-in"

/** All agents are started for the answer, so it is kept for a while. */
const KEPT_MS = 5 * 60_000

/** What has to be done first. */
function lackOf(agents: AgentInfo[] | undefined, agent: string): "update" | "signIn" | undefined {
  const info = agents?.find(({ id }) => id === agent)
  if (info?.tooOld && info.updates) return "update"
  return (info?.signsIn || info?.added) && info.signedIn === false ? "signIn" : undefined
}

/**
 * Under the mark of the agent a chat is to begin with, when it could not answer: before the first words are written,
 * not after.
 */
export function FirstStep({ place, agent: { id, name } }: { place: Place; agent: { id: string; name: string } }) {
  const { data } = useQuery({
    ...agentsQuery(place),
    staleTime: ({ state }) => (lackOf(state.data, id) ? 0 : KEPT_MS),
  })
  const { signIn, isPending } = useAgentSignIn(place)
  const { update, isUpdating } = useAgentUpdate(place, id)
  const lack = lackOf(data, id)
  if (!lack) return null
  return lack === "update" ? (
    <Button busy={isUpdating} onClick={update}>{`Update ${name}`}</Button>
  ) : (
    <Button busy={isPending} onClick={() => signIn(id)}>{`Sign in to ${name}`}</Button>
  )
}
