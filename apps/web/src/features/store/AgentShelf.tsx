import { useQuery } from "@tanstack/react-query"
import type { AgentInfo, StoreAgent } from "@veynode/protocol"
import { Button, ROW_MARK, Spinner, Terminal } from "@veynode/ui"
import { PlusIcon } from "lucide-react"
import type { ReactNode } from "react"

import { useNodes } from "../../data/node"
import { placeKey } from "../../data/nodes"
import { useAppNavigator } from "../../navigation"
import { AgentIcon, AgentMark } from "../../shell/AgentIcon"
import { INSTALL, INSTALL_WINDOWS } from "../../shell/InstallSteps"
import { startWith } from "../../shell/new-chat"
import { NotConnected } from "../../shell/NotConnected"
import { agentsQuery } from "../agents/queries"
import { KnownAgentButton } from "./KnownAgentButton"
import { isKnown, makerOf } from "./known-agents"
import { hasStore, storeQuery } from "./queries"
import { useInstallAgent } from "./use-install-agent"

/** The agents Veynode knows by itself, then those of the public registry of ACP. */
export function AgentShelf({ query }: { query: string }) {
  const { places } = useNodes()
  const there = places.filter(hasStore)
  const [first] = there
  const older = places.find(({ view }) => view.status === "online")
  if (!first) return older ? <TooOld name={older.name} /> : <NotConnected />
  return <Shelf key={placeKey(first)} place={first} isOnly={there.length === 1} query={query} />
}

/** The page can be newer than the Veynode of every computer there is. The new one only runs once the old one has ended. */
const TooOld = ({ name }: { name: string }) => (
  <div className="mx-auto flex min-h-full w-full max-w-lg flex-col justify-center gap-4">
    <p className="text-center text-sm max-md:text-base">
      Veynode on {name} is too old to get agents from here. Update it there
    </p>
    <Terminal command="npm install -g @veynode/cli && vn restart" output="" />
    <p className="px-3 text-sm text-muted-foreground">Or without npm</p>
    <Terminal command={`${INSTALL} sh && vn restart`} output="" />
    <p className="px-3 text-sm text-muted-foreground">On Windows, in PowerShell</p>
    <Terminal command={`${INSTALL_WINDOWS}; vn restart`} output="" />
  </div>
)

type ShelfProps = { place: Parameters<typeof storeQuery>[0]; isOnly: boolean; query: string }

function Shelf({ place, isOnly, query }: ShelfProps) {
  const { data, error } = useQuery(storeQuery(place))
  const { data: agents, isPending } = useQuery(agentsQuery(place))
  // The others can take seconds the first time. They come under these, so nothing moves.
  if (isPending)
    return (
      <div className="grid min-h-full place-items-center">
        <Spinner />
      </div>
    )
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  const isFound = (name: string, by: string) => words.every((word) => `${name} ${by}`.toLowerCase().includes(word))
  const known = (agents ?? []).filter((agent) => isKnown(agent) && isFound(agent.name, makerOf(agent.id)))
  const isLoading = !data && !error
  const listed = (data ?? []).filter(({ name, by }) => isFound(name, by))
  return (
    <ul className="grid content-start gap-x-8 md:grid-cols-2">
      {/* It is also what is left when no other is found. */}
      {(words.length === 0 || (!isLoading && known.length + listed.length === 0)) && (
        <li>
          <OwnLine place={place} />
        </li>
      )}
      {known.map((agent) => (
        <li key={agent.id}>
          <KnownLine place={place} isOnly={isOnly} agent={agent} />
        </li>
      ))}
      {listed.map((agent) => (
        <li key={agent.id}>
          <ListedLine place={place} isOnly={isOnly} agent={agent} />
        </li>
      ))}
      {isLoading && (
        <li className="grid h-15 place-items-center md:col-span-full">
          <Spinner />
        </li>
      )}
      {error && (
        <li role="alert" className="py-2 text-sm wrap-anywhere text-destructive md:col-span-full">
          {error.message}
        </li>
      )}
    </ul>
  )
}

type LineProps = { icon: ReactNode; name: string; detail: string; onOpen: () => void; children?: ReactNode }

/** A press anywhere on it opens it. `children`: what stands at its end, over that. */
const Line = ({ icon, name, detail, onOpen, children }: LineProps) => (
  <div className="relative flex h-15 items-center gap-3 border-b max-md:h-16">
    {icon}
    <div className="min-w-0 flex-1 text-sm max-md:text-base">
      {/* As large as the line. */}
      <button
        type="button"
        className="block max-w-full truncate font-medium after:absolute after:inset-0"
        onClick={onOpen}
      >
        {name}
      </button>
      <span className="block truncate text-muted-foreground max-md:text-sm">{detail}</span>
    </div>
    {children}
  </div>
)

function OwnLine({ place }: { place: ShelfProps["place"] }) {
  const navigator = useAppNavigator()
  return (
    <Line
      icon={
        <span className="grid shrink-0 place-items-center" style={{ width: ROW_MARK, height: ROW_MARK }}>
          <PlusIcon className="size-5" />
        </span>
      }
      name="Add your own"
      detail="Any program that speaks ACP"
      onOpen={() => navigator.openOverlay("add-agent", { param: placeKey(place) })}
    />
  )
}

function KnownLine({ place, isOnly, agent }: Omit<ShelfProps, "query"> & { agent: AgentInfo }) {
  const navigator = useAppNavigator()
  const { id, name } = agent
  return (
    <Line
      icon={<AgentIcon agent={id} size="row" />}
      name={name}
      detail={makerOf(id)}
      onOpen={() => navigator.openOverlay("store-agent", { param: id })}
    >
      {isOnly && <KnownAgentButton place={place} agent={agent} className="relative" />}
    </Line>
  )
}

/** With one computer it can be installed from here; of several the person chooses in what it opens. */
function ListedLine({ place, isOnly, agent }: Omit<ShelfProps, "query"> & { agent: StoreAgent }) {
  const navigator = useAppNavigator()
  const { install, isInstalling } = useInstallAgent(place, agent)
  const { id, name, by, icon, version, installed, canInstall } = agent
  const isCurrent = installed === version
  return (
    <Line
      icon={<AgentMark icon={icon} size={ROW_MARK} />}
      name={name}
      detail={by}
      onOpen={() => navigator.openOverlay("store-agent", { param: id })}
    >
      {isOnly && isCurrent && (
        <Button
          size="sm"
          variant="outline"
          className="relative"
          aria-label={`Start a chat with ${name}`}
          onClick={() => startWith(navigator, place, id)}
        >
          Chat
        </Button>
      )}
      {isOnly && !isCurrent && !canInstall && <span className="text-sm text-muted-foreground">On its website</span>}
      {isOnly && !isCurrent && canInstall && (
        <Button
          size="sm"
          variant="outline"
          className="relative"
          aria-label={`${installed ? "Update" : "Install"} ${name}`}
          disabled={isInstalling}
          onClick={install}
        >
          {isInstalling && <Spinner />}
          {installed ? "Update" : "Install"}
        </Button>
      )}
    </Line>
  )
}
