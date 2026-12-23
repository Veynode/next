import { useQuery } from "@tanstack/react-query"
import { usePage } from "@veynode/navigation/react"
import type { AgentInfo } from "@veynode/protocol"
import { Button, Spinner } from "@veynode/ui"
import { TriangleAlertIcon } from "lucide-react"

import type { Place } from "../../data/nodes"
import { AgentIcon } from "../../shell/AgentIcon"
import { agentsQuery } from "../agents/queries"
import { useInstall } from "../agents/use-install"
import { PerComputer } from "./PerComputer"
import { Row, Rows } from "./Rows"

/** The agents of each computer: whether each is installed, in which version, and signed in. */
export const AgentList = () => <PerComputer>{(place) => <Agents place={place} />}</PerComputer>

function Agents({ place }: { place: Place }) {
  const { agents } = place.view
  const { data: found, error } = useQuery({ ...agentsQuery(place), enabled: usePage().active })
  return (
    <Rows>
      {found
        ? found.map((agent) => <AgentRow key={agent.id} place={place} agent={agent} />)
        : agents.map(({ id, name }) => (
            <Row
              key={id}
              icon={<AgentIcon agent={id} size="row" />}
              name={name}
              value={!error && <Spinner className="size-3.5" />}
            />
          ))}
      {error && <Row icon={<TriangleAlertIcon />} name="Agents" problem="Not checked" reason={error.message} />}
    </Rows>
  )
}

function AgentRow({ place, agent }: { place: Place; agent: AgentInfo }) {
  const { id, name, version, installed, installs, signedIn, signIn } = agent
  const { install, canInstall } = useInstall(place)
  return (
    <Row
      icon={<AgentIcon agent={id} size="row" />}
      name={name}
      value={installed ? version : !installs && "Not installed"}
      problem={signedIn === false && "Not signed in"}
      // What is between backticks is to be typed.
      reason={signIn.split("`").map((part, i) => (i % 2 ? <code key={i}>{part}</code> : part))}
    >
      {installs && (
        <Button
          size="sm"
          variant="outline"
          aria-label={`Install ${name}`}
          disabled={!canInstall}
          onClick={() => install(id)}
        >
          Install
        </Button>
      )}
    </Row>
  )
}
