import { useQuery } from "@tanstack/react-query"
import type { StoreApp } from "@veynode/protocol"
import { AppSticker, Button, Spinner } from "@veynode/ui"
import { PlusIcon } from "lucide-react"

import { useNodes } from "../../data/node"
import { type Place, placeKey } from "../../data/nodes"
import { useAppNavigator } from "../../navigation"
import { AppIcon } from "../../shell/AppIcon"
import { NotConnected } from "../../shell/NotConnected"
import { canSignIn, useServerSignIn } from "../../shell/server-sign-in"
import { foundApps, serverOf } from "./apps"
import { appPictureQuery, appsQuery, hasApps } from "./queries"
import { TooOld } from "./TooOld"
import { useInstallApp } from "./use-install-app"

/** The MCP Apps of the Marketplace. Those with a picture come first. */
export function AppShelf({ query }: { query: string }) {
  const there = useNodes().places.filter(({ view }) => view.status === "online")
  const [first] = there
  const { data, error, refetch } = useQuery(appsQuery(there))
  if (!first) return <NotConnected />
  if (!there.some(hasApps)) return <TooOld name={first.name} to="show Apps here" />
  const only = there.length === 1 ? first : undefined
  const found = foundApps(data ?? [], query)
  const pictured = found.filter(({ hasPicture }) => hasPicture)
  // It is also what is left when no other is found.
  const showsOwn = !query.trim() || found.length === 0
  const others = found.filter(({ hasPicture }) => !hasPicture)
  return (
    <div className="flex flex-col gap-3">
      {pictured.length > 0 && (
        <ul className="grid grid-cols-1 gap-x-8 gap-y-4 md:grid-cols-2">
          {pictured.map((app) => (
            <li key={app.id} className="relative">
              <StoreAppPicture app={app} there={there} className="aspect-[3/2] object-cover object-top" />
              <Line app={app} there={there} only={only} />
            </li>
          ))}
        </ul>
      )}
      {(others.length > 0 || showsOwn) && (
        <ul className="grid grid-cols-1 gap-x-8 md:grid-cols-2">
          {showsOwn && (
            <li className="relative border-b">
              <OwnLine place={first} />
            </li>
          )}
          {others.map((app) => (
            <li key={app.id} className="relative border-b">
              <Line app={app} there={there} only={only} />
            </li>
          ))}
        </ul>
      )}
      {!data && !error && <Spinner className="mx-auto my-4" />}
      {error && (
        <div className="flex flex-col items-center gap-3 py-4 text-center text-sm text-muted-foreground max-md:text-base">
          {error.message}
          <Button size="sm" variant="outline" onClick={() => void refetch()}>
            Try again
          </Button>
        </div>
      )}
    </div>
  )
}

/** It keeps its place until it is there. */
export function StoreAppPicture({ app, there, className }: { app: StoreApp; there: Place[]; className: string }) {
  const { data } = useQuery(appPictureQuery(there, app))
  return data ? (
    <img src={data} alt="" width={1014} height={660} className={`w-full rounded-lg border ${className}`} />
  ) : (
    <div className={`w-full rounded-lg border bg-muted ${className}`} />
  )
}

function OwnLine({ place }: { place: Place }) {
  const navigator = useAppNavigator()
  return (
    <div className="flex h-15 items-center gap-3 max-md:h-16">
      <span className="grid size-8 shrink-0 place-items-center">
        <PlusIcon className="size-5" />
      </span>
      <div className="min-w-0 flex-1 text-sm max-md:text-base">
        <button
          type="button"
          className="block max-w-full truncate font-medium after:absolute after:inset-0"
          onClick={() => navigator.openOverlay("server", { param: placeKey(place) })}
        >
          Add your own
        </button>
        <span className="block truncate text-muted-foreground max-md:text-sm">Any MCP server</span>
      </div>
    </div>
  )
}

type LineProps = { app: StoreApp; there: Place[]; only: Place | undefined }

/** A press on it, or on its picture, says more. Of several computers the person chooses there. */
function Line({ app, there, only }: LineProps) {
  const navigator = useAppNavigator()
  const more = () => navigator.openOverlay("store-app", { param: app.id })
  return (
    <div className="flex h-15 items-center gap-3 max-md:h-16">
      <StoreAppIcon app={app} there={there} size={32} />
      <div className="min-w-0 flex-1 text-sm max-md:text-base">
        {/* As large as all of it. */}
        <button
          type="button"
          className="block max-w-full truncate font-medium after:absolute after:inset-0"
          onClick={more}
        >
          {app.name}
        </button>
        <span className="block truncate text-muted-foreground max-md:text-sm">{app.what}</span>
      </div>
      {only && <Get app={app} place={only} more={more} />}
    </div>
  )
}

function Get({ app, place, more }: { app: StoreApp; place: Place; more: () => void }) {
  const { install, isInstalling } = useInstallApp(app, place)
  const { signIn, isPending } = useServerSignIn(place)
  const server = serverOf(app, place)
  if (server?.status === "sign_in" && !server.switchedOff && canSignIn(place))
    return (
      <Button
        size="sm"
        variant="outline"
        className="relative"
        aria-label={`Sign in to ${app.name}`}
        disabled={isPending}
        onClick={() => signIn(server)}
      >
        Sign in
      </Button>
    )
  if (server) return <span className="text-sm text-muted-foreground">Installed</span>
  return (
    <Button
      size="sm"
      variant="outline"
      className="relative"
      aria-label={`Install ${app.name}`}
      disabled={isInstalling}
      // A program gets the person's rights, which the dialog says first.
      onClick={app.npm === undefined ? install : more}
    >
      {isInstalling && <Spinner />}
      Install
    </Button>
  )
}

/** That of the list, which is there at once. Without one it is what its server gives once a computer has it. */
export function StoreAppIcon({ app, there, size }: { app: StoreApp; there: Place[]; size: number }) {
  const place = there.find((one) => serverOf(app, one))
  const server = place && serverOf(app, place)
  if (app.icon !== undefined || !server) return <AppSticker name={app.name} logo={app.icon} size={size} flat={false} />
  return <AppIcon place={place} server={server.name} size={size} />
}
