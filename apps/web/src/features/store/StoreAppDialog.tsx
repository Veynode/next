import type { OverlayComponent } from "@veynode/navigation/react"
import { EDIT_SERVER_PROTOCOL, type McpServerInfo } from "@veynode/protocol"
import { Button, DialogSubject, Spinner } from "@veynode/ui"

import { useNodes } from "../../data/node"
import { type Place, placeKey } from "../../data/nodes"
import { useAppNavigator } from "../../navigation"
import { ComputerIcon } from "../../shell/ComputerIcon"
import { takeAway } from "../../shell/take-away"
import { apps, serverOf, stateOf, type StoreApp } from "./apps"
import { StoreAppIcon } from "./AppShelf"
import { useInstallApp } from "./use-install-app"

/** One App of the store, `overlay.param`, and the computers it can be on. */
export const StoreAppDialog: OverlayComponent = ({ overlay }) => {
  const there = useNodes().places.filter(({ view }) => view.status === "online")
  const app = apps.find(({ id }) => id === overlay.param)
  if (!app || there.length === 0)
    return <DialogSubject icon={null} name={app ? "Not connected" : "This App is not in the store any more"} />
  const { name, by, what, picture, website, license, needs } = app
  const isProgram = app.npm !== undefined
  const servers = there.map((place) => serverOf(app, place))
  return (
    <>
      <DialogSubject icon={<StoreAppIcon app={app} there={there} size={40} />} name={name} place={by} />
      {picture && <img src={picture} alt="" width={1014} height={660} className="h-auto w-full rounded-lg border" />}
      <p className="text-sm max-md:text-base">{what}</p>
      <div className="flex flex-col gap-2">
        {there.map((place) => (
          <OnComputer key={placeKey(place)} app={app} place={place} isOnly={there.length === 1} />
        ))}
      </div>
      {servers.some((server) => server && stateOf(server) === "Installed") && (
        <p className="text-sm text-muted-foreground">Ask an agent for it in a chat.</p>
      )}
      <dl className="divide-y text-sm max-md:text-base [&>div]:flex [&>div]:justify-between [&>div]:gap-4 [&>div]:py-2.5 [&_dd]:min-w-0 [&_dd]:truncate [&_dt]:text-muted-foreground">
        {needs && (
          <div>
            <dt>Needs</dt>
            <dd>{needs}</dd>
          </div>
        )}
        {license && (
          <div>
            <dt>License</dt>
            <dd>{license}</dd>
          </div>
        )}
        <div>
          <dt>Website</dt>
          <dd>
            <a href={website} target="_blank" rel="noreferrer" className="underline-offset-4 hover:underline">
              {new URL(website).hostname}
            </a>
          </dd>
        </div>
      </dl>
      <p className="text-sm text-muted-foreground">
        {isProgram
          ? "It runs on that computer with all your rights there, as any program you install."
          : `It runs at ${new URL(app.url).hostname}: what agents make with it is sent there.`}
      </p>
    </>
  )
}

function OnComputer({ app, place, isOnly }: { app: StoreApp; place: Place; isOnly: boolean }) {
  const { install, isInstalling } = useInstallApp(app, place)
  const server = serverOf(app, place)
  if (isOnly && !server)
    return (
      <Button size="lg" disabled={isInstalling} onClick={install}>
        {isInstalling && <Spinner />}
        Install
      </Button>
    )
  return (
    <div className="flex min-h-11 items-center gap-2.5 text-sm max-md:text-base">
      <ComputerIcon place={place} size={24} />
      <div className="min-w-0 flex-1">
        <span className="block truncate">{place.name}</span>
        {server && (
          <span className="block text-muted-foreground wrap-anywhere max-md:text-sm" aria-live="polite">
            {stateOf(server)}
            {server.switchedOff ? " in Settings, MCP servers" : server.status === "failed" && `: ${server.error}`}
          </span>
        )}
      </div>
      {server ? (
        <Manage place={place} server={server} />
      ) : (
        <Button
          size="sm"
          variant="outline"
          aria-label={`Install on ${place.name}`}
          disabled={isInstalling}
          onClick={install}
        >
          {isInstalling && <Spinner />}
          Install
        </Button>
      )}
    </div>
  )
}

function Manage({ place, server: { name } }: { place: Place; server: McpServerInfo }) {
  const navigator = useAppNavigator()
  return (
    <>
      {place.view.protocol >= EDIT_SERVER_PROTOCOL && (
        <Button
          size="sm"
          variant="outline"
          aria-label={`Edit on ${place.name}`}
          onClick={() => navigator.openOverlay("server-edit", { param: `${placeKey(place)} ${name}` })}
        >
          Edit
        </Button>
      )}
      <Button
        size="sm"
        variant="outline"
        aria-label={`Remove from ${place.name}`}
        onClick={() => takeAway("server", name, name, place.node)}
      >
        Remove
      </Button>
    </>
  )
}
