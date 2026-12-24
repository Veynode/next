import type { OverlayComponent } from "@veynode/navigation/react"
import { useQuery } from "@tanstack/react-query"
import { EDIT_SERVER_PROTOCOL, type McpServerInfo, type StoreApp } from "@veynode/protocol"
import { Button, DialogSubject, Spinner } from "@veynode/ui"

import { useNodes } from "../../data/node"
import { type Place, placeKey } from "../../data/nodes"
import { useAppNavigator } from "../../navigation"
import { ComputerIcon } from "../../shell/ComputerIcon"
import { canSignIn, useServerSignIn } from "../../shell/server-sign-in"
import { takeAway } from "../../shell/take-away"
import { serverOf } from "./apps"
import { StoreAppIcon, StoreAppPicture } from "./AppShelf"
import { appsQuery } from "./queries"
import { useInstallApp } from "./use-install-app"

/** One App of the Marketplace, `overlay.param`, and the computers it can be on. */
export const StoreAppDialog: OverlayComponent = ({ overlay }) => {
  const there = useNodes().places.filter(({ view }) => view.status === "online")
  const { data, error, isLoading } = useQuery(appsQuery(there))
  const app = data?.find(({ id }) => id === overlay.param)
  if (isLoading) return <DialogSubject icon={null} name={<Spinner />} />
  if (error) return <DialogSubject icon={null} name={error.message} />
  if (!app || there.length === 0)
    return <DialogSubject icon={null} name={app ? "Not connected" : "This App is not in the Marketplace any more"} />
  const { name, by, what, hasPicture, website, license, needs } = app
  const isProgram = app.npm !== undefined
  return (
    <>
      <DialogSubject icon={<StoreAppIcon app={app} there={there} size={40} />} name={name} place={by} />
      {hasPicture && <StoreAppPicture app={app} there={there} className="aspect-[1014/660]" />}
      <p className="text-sm max-md:text-base">{what}</p>
      <div className="flex flex-col gap-2">
        {there.map((place) => (
          <OnComputer key={placeKey(place)} app={app} place={place} isOnly={there.length === 1} />
        ))}
      </div>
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

function stateOf({ status, error, switchedOff }: McpServerInfo): string {
  if (switchedOff) return "Switched off in Settings, MCP servers"
  if (status === "sign_in") return "Not signed in"
  if (status === "failed") return `Not working: ${error}`
  // The first time it may have to be downloaded.
  return status === "connecting" ? "Starting" : "Installed"
}

function Manage({ place, server }: { place: Place; server: McpServerInfo }) {
  const navigator = useAppNavigator()
  const { signIn, isPending } = useServerSignIn(place)
  const { name, status, switchedOff } = server
  return (
    <>
      {status === "sign_in" && !switchedOff && canSignIn(place) && (
        <Button size="sm" disabled={isPending} onClick={() => signIn(server)}>
          Sign in
        </Button>
      )}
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
