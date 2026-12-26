import type { OverlayComponent } from "@veynode/navigation/react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import type { McpServerInfo, StoreApp } from "@veynode/protocol"
import {
  Button,
  DialogSubject,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  Spinner,
} from "@veynode/ui"
import { EllipsisIcon } from "lucide-react"

import { useNodes } from "../../data/node"
import { type Place, placeKey } from "../../data/nodes"
import { nodeMutation } from "../../data/queries"
import { useAppNavigator } from "../../navigation"
import { ComputerIcon } from "../../shell/ComputerIcon"
import { useServerSignIn, whyNoSignIn } from "../../shell/server-sign-in"
import { takeAway } from "../../shell/take-away"
import { neededSystem, runsOn, serverOf, stateOf, wantsSignIn } from "./apps"
import { StoreAppIcon, StoreAppPicture } from "./AppShelf"
import { Facts } from "./parts"
import { appsQuery, versionQuery } from "./queries"
import { useInstallApp } from "./use-install-app"

/** One App of the Marketplace, `overlay.param`, and the computers it can be on. */
export const StoreAppDialog: OverlayComponent = ({ overlay }) => {
  const there = useNodes().places.filter(({ view }) => view.status === "online")
  const { data, error, isLoading } = useQuery(appsQuery(there))
  const app = data?.find(({ id }) => id === overlay.param)
  if (there.length === 0) return <DialogSubject icon={null} name="Not connected" />
  if (isLoading) return <DialogSubject icon={null} name={<Spinner />} />
  if (error) return <DialogSubject icon={null} name={error.message} />
  if (!app) return <DialogSubject icon={null} name="This App is not in the Marketplace any more" />
  const { name, by, what, hasPicture, website, license, needs } = app
  const isProgram = app.npm !== undefined
  const servers = there.map((place) => serverOf(app, place))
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
      {servers.some((server) => server && stateOf(server) === "Installed") && (
        <p className="text-sm text-muted-foreground">Ask an agent for it in a chat.</p>
      )}
      <Facts>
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
      </Facts>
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
  const canRun = runsOn(app, place)
  const queries = useQueryClient()
  const { data: { installed, newest } = {} } = useQuery(versionQuery(place, server))
  const { mutate: update, isPending: isUpdating } = useMutation({
    ...nodeMutation("server/update", place.node),
    onSettled: () => queries.invalidateQueries({ queryKey: ["app-version", placeKey(place)] }),
  })
  const isOld = installed !== undefined && newest !== undefined && installed !== newest
  const hasUpdate = server !== undefined && !server.switchedOff && (isOld || isUpdating)
  const why =
    server?.status === "failed" ? server.error : server && wantsSignIn(server) ? whyNoSignIn(place) : undefined
  if (isOnly && !server && canRun)
    return (
      <Button size="lg" busy={isInstalling} onClick={install}>
        Install
      </Button>
    )
  const versions = isOld ? `${installed} → ${newest}` : installed
  const state = server && [stateOf(server) === "Installed" && isOld ? undefined : stateOf(server), versions]
  return (
    <div className="flex min-h-11 items-center gap-2.5 text-sm max-md:text-base">
      <ComputerIcon place={place} size={24} />
      <div className="min-w-0 flex-1">
        <span className="block truncate">{place.name}</span>
        {server && (
          <span className="block text-muted-foreground wrap-anywhere max-md:text-sm" aria-live="polite">
            {state?.filter(Boolean).join(" · ")}
            {server.switchedOff ? " in Settings, MCP servers" : why && `: ${why}`}
          </span>
        )}
        {!server && !canRun && (
          <span className="block text-muted-foreground max-md:text-sm">Needs {neededSystem(app)}</span>
        )}
      </div>
      {server && (
        <div className="flex flex-none items-center gap-1">
          {hasUpdate && (
            <Button
              size="sm"
              aria-label={`Update on ${place.name}`}
              busy={isUpdating}
              onClick={() => update({ name: server.name })}
            >
              Update
            </Button>
          )}
          <Manage place={place} server={server} />
        </div>
      )}
      {!server && canRun && (
        <Button
          size="sm"
          variant="outline"
          aria-label={`Install on ${place.name}`}
          busy={isInstalling}
          onClick={install}
        >
          Install
        </Button>
      )}
    </div>
  )
}

function Manage({ place, server }: { place: Place; server: McpServerInfo }) {
  const navigator = useAppNavigator()
  const { signIn, isPending } = useServerSignIn(place)
  const { name } = server
  return (
    <>
      {wantsSignIn(server) && whyNoSignIn(place) === undefined && (
        <Button size="sm" busy={isPending} onClick={() => signIn(server)}>
          Sign in
        </Button>
      )}
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              variant="ghost"
              size="icon"
              className="-mr-2 max-md:-mr-3"
              aria-label={`More about it on ${place.name}`}
            />
          }
        >
          <EllipsisIcon />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-48">
          <DropdownMenuItem
            onClick={() => navigator.openOverlay("server-edit", { param: `${placeKey(place)} ${name}` })}
          >
            Edit
          </DropdownMenuItem>
          <DropdownMenuItem variant="destructive" onClick={() => takeAway("server", name, name, place.node)}>
            Remove
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </>
  )
}
