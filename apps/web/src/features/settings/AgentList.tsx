import { useMutation, useQuery } from "@tanstack/react-query"
import { type AgentInfo, SYNC_SINCE, type SyncSince } from "@veynode/protocol"
import {
  Button,
  DropdownMenuItem,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Spinner,
  Switch,
} from "@veynode/ui"
import { HistoryIcon, PlusIcon, TriangleAlertIcon } from "lucide-react"

import { useNodes } from "../../data/node"
import { type Place, placeKey } from "../../data/nodes"
import { nodeMutation } from "../../data/queries"
import { useAppNavigator } from "../../navigation"
import { AgentIcon } from "../../shell/AgentIcon"
import { ComputerIcon } from "../../shell/ComputerIcon"
import { takeAway } from "../../shell/take-away"
import { agentsQuery, useAgentSignIn, useAgentUpdate } from "../../shell/agent-sign-in"
import { useInstall } from "../agents/use-install"
import { AddTo, PerComputer } from "./PerComputer"
import { Row, RowActions, Rows, Section } from "./Rows"

/** The agents of each computer: whether each is installed, in which version, and signed in. */
export const AgentList = () => (
  <div className="flex flex-col gap-4">
    <PerComputer
      action={(place) => <AddTo place={place} overlay="add-agent" label={`Add your own agent to ${place.name}`} />}
    >
      {(place) => <Agents place={place} />}
    </PerComputer>
    <SyncChats />
  </div>
)

/** Whether what an agent has from elsewhere is among the chats too. */
function SyncChats() {
  // One from before does not know the setting.
  const places = useNodes().places.filter(({ view }) => view.understood && view.config.syncChats !== undefined)
  if (places.length === 0) return null
  return (
    <Section name="Sync chats">
      <Rows>
        {places.map((place) => (
          <SyncRow key={placeKey(place)} place={place} />
        ))}
      </Rows>
      <p className="px-3 pt-1 text-sm text-muted-foreground">
        With the switch on, the sessions of the agents on that computer are in your chats, also those from a terminal,
        and follow what is said there. Turning it off takes away the ones you have not written in here.
      </p>
    </Section>
  )
}

const SINCE_NAMES: Record<SyncSince, string> = { week: "Last 7 days", month: "Last 30 days", all: "All" }

function SyncRow({ place }: { place: Place }) {
  const { name, node, view } = place
  const set = useMutation(nodeMutation("config/set", node))
  const { syncChats: isOn, syncSince } = view.config
  return (
    <>
      <Row icon={<ComputerIcon place={place} size="row" />} name={name}>
        <Switch
          aria-label={`Sync chats of ${name}`}
          checked={isOn}
          onCheckedChange={(syncChats) => set.mutate({ syncChats })}
        />
      </Row>
      {isOn && (
        <Row icon={<HistoryIcon className="text-muted-foreground" />} name="Show">
          <Select value={syncSince} onValueChange={(since) => since && set.mutate({ syncSince: since })}>
            <SelectTrigger aria-label={`Which chats of ${name}`}>
              <SelectValue>{(value: SyncSince) => SINCE_NAMES[value]}</SelectValue>
            </SelectTrigger>
            <SelectContent
              align="end"
              alignItemWithTrigger={false}
              className="w-auto max-w-(--available-width) min-w-(--anchor-width)"
            >
              {SYNC_SINCE.map((value) => (
                <SelectItem key={value} value={value}>
                  {SINCE_NAMES[value]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Row>
      )}
    </>
  )
}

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
  const signInTo = useAgentSignIn(place)
  const { update, isUpdating } = useAgentUpdate(place, id)
  const mustUpdate = tooOld === true && updates === true
  const canSignIn = added !== undefined || signsIn === true
  // First the one, then the other.
  const toDo = mustUpdate || isUpdating ? "update" : canSignIn && signedIn === false ? "signIn" : undefined
  const openSignIn = () => signInTo(id)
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
        <Button size="sm" variant="outline" aria-label={`Sign in to ${name}`} onClick={openSignIn}>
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
