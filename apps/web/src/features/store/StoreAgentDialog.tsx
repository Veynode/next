import { useQuery } from "@tanstack/react-query"
import type { OverlayComponent } from "@veynode/navigation/react"
import type { AgentInfo, StoreAgent } from "@veynode/protocol"
import { Button, DialogSubject, Spinner } from "@veynode/ui"
import type { ReactNode } from "react"

import { useNodes } from "../../data/node"
import { type Place, placeKey } from "../../data/nodes"
import { useAppNavigator } from "../../navigation"
import { AgentIcon, AgentMark } from "../../shell/AgentIcon"
import { ComputerIcon } from "../../shell/ComputerIcon"
import { startWith } from "../../shell/new-chat"
import { agentsQuery } from "../agents/queries"
import { KnownAgentButton } from "./KnownAgentButton"
import { isKnown, makerOf } from "./known-agents"
import { hasStore, sizeQuery, storeQuery } from "./queries"
import { useInstallAgent } from "./use-install-agent"

/** One agent of the store, `overlay.param`, and the computers it can be on. */
export const StoreAgentDialog: OverlayComponent = ({ overlay }) => {
  const id = overlay.param ?? ""
  const there = useNodes().places.filter(({ view }) => view.status === "online")
  const first = there.find(hasStore)
  if (!first) return <DialogSubject icon={null} name="Not connected" />
  return <About id={id} first={first} there={there} />
}

/** `first`: of those `there`, the first that knows the registry. An older Veynode does not. */
type AboutProps = { id: string; first: Place; there: Place[] }

function About(props: AboutProps) {
  const { data, isPending } = useQuery(agentsQuery(props.first))
  if (isPending) return <Spinner className="mx-auto my-6" />
  const known = data?.find((one) => one.id === props.id && isKnown(one))
  return known ? <Known agent={known} there={props.there} /> : <Listed {...props} />
}

function Known({ agent: { id, name, installed }, there }: { agent: AgentInfo; there: Place[] }) {
  return (
    <>
      <DialogSubject icon={<AgentIcon agent={id} size={40} />} name={name} place={makerOf(id)} />
      <div className="flex flex-col gap-2">
        {there.map((place) => (
          <KnownOn key={placeKey(place)} place={place} id={id} isOnly={there.length === 1} />
        ))}
      </div>
      {!(installed && there.length === 1) && (
        <p className="text-sm text-muted-foreground">
          Install opens a terminal with the command of its maker. Press Enter to run it.
        </p>
      )}
    </>
  )
}

function KnownOn({ place, id, isOnly }: { place: Place; id: string; isOnly: boolean }) {
  const { data } = useQuery(agentsQuery(place))
  const agent = data?.find((one) => one.id === id)
  const button = agent ? (
    <KnownAgentButton place={place} agent={agent} isLarge={isOnly} />
  ) : data ? (
    <Older />
  ) : (
    <Spinner />
  )
  return isOnly ? button : <OnComputer place={place}>{button}</OnComputer>
}

const OnComputer = ({ place, children }: { place: Place; children: ReactNode }) => (
  <div className="flex h-11 items-center gap-2.5 text-sm max-md:text-base">
    <ComputerIcon place={place} size={24} />
    <span className="min-w-0 flex-1 truncate">{place.name}</span>
    {children}
  </div>
)

const Older = () => <span className="text-muted-foreground">Older version</span>

function Listed({ id, first, there }: AboutProps) {
  const { data, error } = useQuery(storeQuery(first))
  const { data: size } = useQuery(sizeQuery(first, id))
  const agent = data?.find((one) => one.id === id)
  if (!agent)
    return error ? (
      <>
        <DialogSubject icon={null} name="This agent cannot be shown now" />
        <p className="text-sm wrap-anywhere text-muted-foreground max-md:text-base">{error.message}</p>
      </>
    ) : data ? (
      <DialogSubject icon={null} name="This agent is not in the Marketplace any more" />
    ) : (
      <Spinner className="mx-auto my-6" />
    )
  const { name, by, icon, version, license, website, canInstall, installed } = agent
  const isElsewhere = there.length === 1 && !canInstall && !installed
  return (
    <>
      <DialogSubject icon={<AgentMark icon={icon} size={40} />} name={name} place={by} />
      {isElsewhere && website ? (
        <Button size="lg" render={<a href={website} target="_blank" rel="noreferrer" />} nativeButton={false}>
          Get it on its website
        </Button>
      ) : (
        <div className="flex flex-col gap-2">
          {there.map((place) =>
            hasStore(place) ? (
              <Install key={placeKey(place)} place={place} id={id} isOnly={there.length === 1} />
            ) : (
              <OnComputer key={placeKey(place)} place={place}>
                <Older />
              </OnComputer>
            ),
          )}
        </div>
      )}
      <dl className="divide-y text-sm max-md:text-base [&>div]:flex [&>div]:justify-between [&>div]:gap-4 [&>div]:py-2.5 [&_dd]:min-w-0 [&_dd]:truncate [&_dt]:text-muted-foreground">
        <div>
          <dt>Version</dt>
          <dd>{version}</dd>
        </div>
        <div>
          <dt>Size</dt>
          {/* Its place is there from the start: nothing moves. */}
          <dd>{size === undefined ? "…" : size === null ? "Not known" : inMegabytes(size)}</dd>
        </div>
        {license && (
          <div>
            <dt>License</dt>
            <dd>{license}</dd>
          </div>
        )}
        {website && (
          <div>
            <dt>Website</dt>
            <dd>
              <a href={website} target="_blank" rel="noreferrer" className="underline-offset-4 hover:underline">
                {new URL(website).hostname}
              </a>
            </dd>
          </div>
        )}
      </dl>
      <p className="text-sm text-muted-foreground">
        {isElsewhere
          ? "Veynode cannot install this one. Once you have it, add it with its command: Store, Add your own."
          : "It runs on that computer with all your rights there, as any program you install."}
      </p>
    </>
  )
}

const inMegabytes = (bytes: number) => (bytes < 1e6 ? "Less than 1 MB" : `${Math.round(bytes / 1e6)} MB`)

function Install({ place, id, isOnly }: { place: Place; id: string; isOnly: boolean }) {
  const { data, error, refetch } = useQuery(storeQuery(place))
  const agent: StoreAgent | undefined = data?.find((one) => one.id === id)
  const { install, isInstalling } = useInstallAgent(place, { id })
  const navigator = useAppNavigator()
  const { version, installed, canInstall = false } = agent ?? {}
  const isCurrent = installed !== undefined && installed === version
  // That computer could not read the list.
  const failed = !agent && error !== null
  const what = failed
    ? "Try again"
    : !data
      ? "…"
      : isCurrent
        ? isOnly
          ? "Start a chat"
          : "Chat"
        : !canInstall
          ? "Not here"
          : installed
            ? "Update"
            : "Install"
  const button = (
    <Button
      size={isOnly ? "lg" : "sm"}
      variant={isOnly ? "default" : "outline"}
      aria-label={isOnly ? undefined : `${what} on ${place.name}`}
      title={failed ? error.message : undefined}
      disabled={(!canInstall && !isCurrent && !failed) || isInstalling}
      onClick={failed ? () => void refetch() : isCurrent ? () => startWith(navigator, place, id) : install}
    >
      {isInstalling && <Spinner />}
      {what}
    </Button>
  )
  return isOnly ? button : <OnComputer place={place}>{button}</OnComputer>
}
