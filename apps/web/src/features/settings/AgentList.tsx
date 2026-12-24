import { useQuery } from "@tanstack/react-query"
import { type AgentInfo, STORE_PROTOCOL } from "@veynode/protocol"
import { Button, DropdownMenuItem, Spinner } from "@veynode/ui"
import { PlusIcon, TriangleAlertIcon } from "lucide-react"

import { useNodes } from "../../data/node"
import { type Place, placeKey } from "../../data/nodes"
import { useAppNavigator } from "../../navigation"
import { AgentIcon } from "../../shell/AgentIcon"
import { takeAway } from "../../shell/take-away"
import { agentsQuery } from "../agents/queries"
import { useInstall } from "../agents/use-install"
import { AddTo, PerComputer } from "./PerComputer"
import { Row, RowActions, Rows } from "./Rows"

/** The agents of each computer: whether each is installed, in which version, and signed in. */
export const AgentList = () => (
  <PerComputer
    action={(place) =>
      place.view.protocol >= STORE_PROTOCOL && (
        <AddTo place={place} overlay="add-agent" label={`Add your own agent to ${place.name}`} />
      )
    }
  >
    {(place) => <Agents place={place} />}
  </PerComputer>
)

/** Beside the page's title. */
export function OpenStore() {
  const navigator = useAppNavigator()
  if (!useNodes().places.some(({ view }) => view.protocol >= STORE_PROTOCOL)) return null
  return (
    <Button
      variant="ghost"
      size="icon"
      aria-label="Get more agents"
      title="Get more agents"
      onClick={() => navigator.openOverlay("store")}
    >
      <PlusIcon />
    </Button>
  )
}

function Agents({ place }: { place: Place }) {
  const { agents } = place.view
  const { data, error } = useQuery(agentsQuery(place))
  // One that was removed is not asked for again, and may still be brought back.
  const found = data?.filter(({ id, added }) => !added || agents.some((one) => one.id === id))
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
  const { id, name, version, installed, installs, signedIn, signIn, added } = agent
  const navigator = useAppNavigator()
  const { install, canInstall } = useInstall(place)
  const openSignIn = () => navigator.openOverlay("agent-sign-in", { param: `${id}:${placeKey(place)}` })
  return (
    <Row
      icon={<AgentIcon agent={id} size="row" />}
      name={name}
      value={installed ? version : !installs && "Not installed"}
      problem={signedIn === false && !added && "Not signed in"}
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
      {added && signedIn === false && (
        <Button size="sm" variant="outline" aria-label={`Sign in to ${name}`} onClick={openSignIn}>
          Sign in
        </Button>
      )}
      {added && (
        <RowActions of={name}>
          {signedIn !== false && <DropdownMenuItem onClick={openSignIn}>Sign in</DropdownMenuItem>}
          <DropdownMenuItem variant="destructive" onClick={() => takeAway("agent", id, name, place.node)}>
            Remove
          </DropdownMenuItem>
        </RowActions>
      )}
    </Row>
  )
}
