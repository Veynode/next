import { useQuery } from "@tanstack/react-query"
import { STORE_PROTOCOL } from "@veynode/protocol"
import { Action, Actions } from "@veynode/ui"
import { ChevronRightIcon, StoreIcon } from "lucide-react"

import type { Place } from "../../data/nodes"
import { useAppNavigator } from "../../navigation"
import { AgentIcon } from "../../shell/AgentIcon"
import { agentsQuery } from "../agents/queries"
import { useInstall } from "../agents/use-install"

/** It has models for whoever is signed in nowhere. */
const RECOMMENDED = "opencode"

/** For a computer without an agent, where nobody can chat: those it could have. */
export function AgentsToGet({ place }: { place: Place }) {
  const navigator = useAppNavigator()
  const { data: agents = [] } = useQuery(agentsQuery(place))
  const { install, canInstall } = useInstall(place)
  const toGet = agents
    .filter(({ installs }) => installs)
    .toSorted((a, b) => Number(b.id === RECOMMENDED) - Number(a.id === RECOMMENDED))
  const hasStore = place.view.protocol >= STORE_PROTOCOL
  if (toGet.length === 0 && !hasStore) return null
  return (
    <section className="mb-4">
      <h2 className="mb-2 px-3 text-sm text-muted-foreground max-md:text-base">To chat, install an agent</h2>
      <Actions>
        {toGet.map(({ id, name }) => (
          <Action
            key={id}
            icon={<AgentIcon agent={id} size="row" />}
            name={name}
            detail={id === RECOMMENDED && "Recommended, needs no account"}
            end={<span className="text-muted-foreground">Install</span>}
            disabled={!canInstall}
            onClick={() => install(id)}
          />
        ))}
        {hasStore && (
          <Action
            icon={<StoreIcon />}
            name="More agents"
            end={<ChevronRightIcon className="size-4 text-muted-foreground" />}
            onClick={() => navigator.openOverlay("store")}
          />
        )}
      </Actions>
    </section>
  )
}
