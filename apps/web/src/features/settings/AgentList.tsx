import { useQuery } from "@tanstack/react-query"
import type { AgentInfo } from "@veynode/protocol"
import { Button, DropdownMenuItem, Spinner } from "@veynode/ui"
import { PlusIcon, TriangleAlertIcon } from "lucide-react"

import { useNodes } from "../../data/node"
import type { Place } from "../../data/nodes"
import { useAppNavigator } from "../../navigation"
import { AgentIcon } from "../../shell/AgentIcon"
import { takeAway } from "../../shell/take-away"
import { agentsQuery, useAgentSignIn, useAgentUpdate } from "../../shell/agent-sign-in"
import { useInstall } from "../agents/use-install"
import { AddTo, PerComputer } from "./PerComputer"
import { Row, RowActions, Rows } from "./Rows"

/** The agents of each computer: whether each is installed, in which version, and signed in. */
export const AgentList = () => (
  <PerComputer
    action={(place) => <AddTo place={place} overlay="add-agent" label={`Add your own agent to ${place.name}`} />}
  >
    {(place) => <Agents place={place} />}
  </PerComputer>
)

/** Beside the page's title. */
export function OpenStore() {
  const navigator = useAppNavigator()
  if (!useNodes().places.some(({ view }) => view.understood)) return null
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
  const { id, name, version, installed, installs, signedIn, signIn, signsIn, updates, tooOld, added } = agent
  const { install, isInstalling, canInstall } = useInstall(place, agent)
  const own = useAgentSignIn(place)
  const { update, isUpdating } = useAgentUpdate(place, id)
  const mustUpdate = tooOld === true && updates === true
  const canSignIn = added !== undefined || signsIn === true
  // First the one, then the other.
  const toDo = mustUpdate || isUpdating ? "update" : canSignIn && signedIn === false ? "signIn" : undefined
  const openSignIn = () => own.signIn(id)
  return (
    <Row
      icon={<AgentIcon agent={id} size="row" />}
      name={name}
      detail={installed && version}
      value={!installed && !installs && "Not installed"}
      problem={tooOld ? !mustUpdate && "Too old" : signedIn === false && !canSignIn && "Not signed in"}
      // What is between backticks is to be typed.
      reason={
        tooOld
          ? `Veynode needs a newer version of ${name}.`
          : signIn.split("`").map((part, i) => (i % 2 ? <code key={i}>{part}</code> : part))
      }
    >
      {installs && (
        <Button
          size="sm"
          variant="outline"
          aria-label={`Install ${name}`}
          busy={isInstalling}
          disabled={!canInstall}
          onClick={install}
        >
          Install
        </Button>
      )}
      {toDo === "update" && (
        <Button size="sm" variant="outline" aria-label={`Update ${name}`} busy={isUpdating} onClick={update}>
          Update
        </Button>
      )}
      {toDo === "signIn" && (
        <Button
          size="sm"
          variant="outline"
          disabled={own.isPending}
          aria-label={`Sign in to ${name}`}
          onClick={openSignIn}
        >
          Sign in
        </Button>
      )}
      {/* While there is something to do, its button is at the end, as Install is. */}
      {(added || (!toDo && (canSignIn || updates))) && (
        <RowActions of={name}>
          {updates && <DropdownMenuItem onClick={update}>Update</DropdownMenuItem>}
          {canSignIn && !toDo && <DropdownMenuItem onClick={openSignIn}>Sign in</DropdownMenuItem>}
          {added && (
            <DropdownMenuItem variant="destructive" onClick={() => takeAway("agent", id, name, place.node)}>
              Remove
            </DropdownMenuItem>
          )}
        </RowActions>
      )}
    </Row>
  )
}
