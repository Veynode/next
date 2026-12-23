import { useQuery } from "@tanstack/react-query"
import { Action, Actions } from "@veynode/ui"

import type { Place } from "../../data/nodes"
import { AgentIcon } from "../../shell/AgentIcon"
import { agentsQuery } from "../agents/queries"
import { useInstall } from "../agents/use-install"

/** For a computer without an agent, where nobody can chat: those it could have. */
export function AgentsToGet({ place }: { place: Place }) {
  const { data: agents = [] } = useQuery(agentsQuery(place))
  const { install, canInstall } = useInstall(place)
  const toGet = agents.filter(({ installs }) => installs)
  if (toGet.length === 0) return null
  return (
    <section className="mb-4">
      <h2 className="mb-2 px-3 text-sm text-muted-foreground max-md:text-base">To chat, install an agent</h2>
      <Actions>
        {toGet.map(({ id, name }) => (
          <Action
            key={id}
            icon={<AgentIcon agent={id} size="row" />}
            name={name}
            end={<span className="text-muted-foreground">Install</span>}
            disabled={!canInstall}
            onClick={() => install(id)}
          />
        ))}
      </Actions>
    </section>
  )
}
