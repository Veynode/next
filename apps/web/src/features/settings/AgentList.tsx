import { useQuery } from "@tanstack/react-query"
import type { AgentInfo } from "@veynode/protocol"
import { Spinner } from "@veynode/ui"
import { TriangleAlertIcon } from "lucide-react"

import type { Place } from "../../data/nodes"
import { AgentIcon } from "../../shell/AgentIcon"
import { PerComputer } from "./PerComputer"
import { agentsQuery } from "./queries"
import { Row, Rows } from "./Rows"

/** The agents of each computer: whether each is installed, in which version, and signed in. */
export const AgentList = () => <PerComputer>{(place) => <Agents place={place} />}</PerComputer>

function Agents({ place }: { place: Place }) {
  const { agents } = place.view
  const { data: found, error } = useQuery(agentsQuery(place))
  return (
    <Rows>
      {found
        ? found.map((agent) => <AgentRow key={agent.id} {...agent} />)
        : agents.map(({ id, name }) => (
            <Row
              key={id}
              icon={<AgentIcon agent={id} size={24} />}
              name={name}
              value={!error && <Spinner className="size-3.5" />}
            />
          ))}
      {error && (
        <Row
          icon={<TriangleAlertIcon className="size-5" />}
          name="Agents"
          problem="Not checked"
          reason={error.message}
        />
      )}
    </Rows>
  )
}

function AgentRow({ id, name, version, installed, signedIn, signIn }: AgentInfo) {
  return (
    <Row
      icon={<AgentIcon agent={id} size={24} />}
      name={name}
      value={installed ? version : "Not installed"}
      problem={signedIn === false && "Not signed in"}
      // What is between backticks is to be typed.
      reason={signIn.split("`").map((part, i) => (i % 2 ? <code key={i}>{part}</code> : part))}
    />
  )
}
