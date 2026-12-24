import { useQuery } from "@tanstack/react-query"
import type { StoreAgent } from "@veynode/protocol"
import { Button, ROW_MARK, Spinner, Terminal } from "@veynode/ui"
import { PlusIcon } from "lucide-react"

import { useNodes } from "../../data/node"
import { placeKey } from "../../data/nodes"
import { useAppNavigator } from "../../navigation"
import { AgentMark } from "../../shell/AgentIcon"
import { INSTALL } from "../../shell/InstallSteps"
import { startWith } from "../../shell/new-chat"
import { NotConnected } from "../../shell/NotConnected"
import { hasStore, storeQuery } from "./queries"
import { useInstallAgent } from "./use-install-agent"

/** The agents of the public registry of ACP. */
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
  </div>
)

type ShelfProps = { place: Parameters<typeof storeQuery>[0]; isOnly: boolean; query: string }

function Shelf({ place, isOnly, query }: ShelfProps) {
  const { data, error } = useQuery(storeQuery(place))
  if (error)
    return (
      <p role="alert" className="py-2 text-sm wrap-anywhere text-destructive">
        {error.message}
      </p>
    )
  if (!data)
    return (
      <div className="grid min-h-full place-items-center">
        <Spinner />
      </div>
    )
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  const found = data.filter(({ name, by }) => words.every((word) => `${name} ${by}`.toLowerCase().includes(word)))
  return (
    <ul className="grid content-start gap-x-8 md:grid-cols-2">
      {/* It is also what is left when no other is found. */}
      {(words.length === 0 || found.length === 0) && (
        <li>
          <OwnLine place={place} />
        </li>
      )}
      {found.map((agent) => (
        <li key={agent.id}>
          <Line place={place} isOnly={isOnly} agent={agent} />
        </li>
      ))}
    </ul>
  )
}

const line = "relative flex h-15 items-center gap-3 border-b max-md:h-16"

function OwnLine({ place }: { place: ShelfProps["place"] }) {
  const navigator = useAppNavigator()
  return (
    <div className={line}>
      <span className="grid shrink-0 place-items-center" style={{ width: ROW_MARK, height: ROW_MARK }}>
        <PlusIcon className="size-5" />
      </span>
      <div className="min-w-0 flex-1 text-sm max-md:text-base">
        <button
          type="button"
          className="block max-w-full truncate font-medium after:absolute after:inset-0"
          onClick={() => navigator.openOverlay("add-agent", { param: placeKey(place) })}
        >
          Add your own
        </button>
        <span className="block truncate text-muted-foreground max-md:text-sm">Any program that speaks ACP</span>
      </div>
    </div>
  )
}

/** A press on it says more. With one computer it can be installed from here; of several the person chooses there. */
function Line({ place, isOnly, agent }: Omit<ShelfProps, "query"> & { agent: StoreAgent }) {
  const navigator = useAppNavigator()
  const { install, isInstalling } = useInstallAgent(place, agent)
  const { id, name, by, icon, version, installed, canInstall } = agent
  const more = () => navigator.openOverlay("store-agent", { param: id })
  const isCurrent = installed === version
  return (
    <div className={line}>
      <AgentMark icon={icon} size={ROW_MARK} />
      <div className="min-w-0 flex-1 text-sm max-md:text-base">
        {/* As large as the line. */}
        <button
          type="button"
          className="block max-w-full truncate font-medium after:absolute after:inset-0"
          onClick={more}
        >
          {name}
        </button>
        <span className="block truncate text-muted-foreground max-md:text-sm">{by}</span>
      </div>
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
    </div>
  )
}
