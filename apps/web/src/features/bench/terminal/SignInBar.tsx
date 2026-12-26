import { useQuery } from "@tanstack/react-query"
import { usePage } from "@veynode/navigation/react"
import { Button, Notice } from "@veynode/ui"

import { usePlace } from "../../../data/node"
import { useAppNavigator } from "../../../navigation"
import { agentsQuery } from "../../../shell/agent-sign-in"
import { AgentIcon } from "../../../shell/AgentIcon"
import { startWith } from "../../../shell/new-chat"

/** While somebody looks here, it is soon seen that they are signed in. */
const LOOK_MS = 4000

/** Over a terminal that is there to sign in to an agent: says when that is done, and leads to a chat. */
export function SignInBar({ sessionId, agent }: { sessionId: string; agent: string }) {
  const navigator = useAppNavigator()
  const place = usePlace(sessionId)
  const { active } = usePage()
  const { data } = useQuery({
    ...agentsQuery(place),
    enabled: active,
    // One that was added has to start for that: it is asked when the person comes back.
    refetchInterval: ({ state }) => {
      const now = state.data?.find(({ id }) => id === agent)
      return now?.signsIn && now.signedIn === false ? LOOK_MS : false
    },
  })
  const info = data?.find(({ id }) => id === agent)
  const name = info?.name ?? place.view.agents.find(({ id }) => id === agent)?.name ?? agent
  return (
    <Notice className="mx-3 my-2">
      <AgentIcon agent={agent} size={20} />
      <span className="min-w-0 flex-1">
        {info?.signedIn ? `Signed in to ${name}` : `Follow the steps below to sign in to ${name}`}
      </span>
      {info && info.signedIn !== false && (
        <Button size="sm" onClick={() => startWith(navigator, place, agent)}>
          Start a chat
        </Button>
      )}
    </Notice>
  )
}
