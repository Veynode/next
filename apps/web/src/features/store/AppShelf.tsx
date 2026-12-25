import { useQuery } from "@tanstack/react-query"
import type { StoreApp } from "@veynode/protocol"
import { AppSticker, Button, ROW_MARK, Spinner } from "@veynode/ui"

import { useNodes } from "../../data/node"
import { type Place, placeKey } from "../../data/nodes"
import { useAppNavigator } from "../../navigation"
import { AppIcon } from "../../shell/AppIcon"
import { NotConnected } from "../../shell/NotConnected"
import { useServerSignIn, whyNoSignIn } from "../../shell/server-sign-in"
import { foundApps, serverOf, stateOf, wantsSignIn } from "./apps"
import { Line, OwnLine } from "./parts"
import { appPictureQuery, appsQuery } from "./queries"
import { useInstallApp } from "./use-install-app"

/** The MCP Apps of the Marketplace. Those with a picture come first, in pairs. */
export function AppShelf({ query }: { query: string }) {
  const navigator = useAppNavigator()
  const there = useNodes().places.filter(({ view }) => view.status === "online")
  const [first] = there
  const { data, error, refetch } = useQuery(appsQuery(there))
  if (!first) return <NotConnected />
  const only = there.length === 1 ? first : undefined
  const found = foundApps(data ?? [], query, there)
  const withPicture = found.filter(({ hasPicture }) => hasPicture)
  // Two in a row: one alone would leave a hole beside it, so it is a line as the others.
  const pictured = withPicture.slice(0, withPicture.length - (withPicture.length % 2))
  // It is also what is left when no other is found.
  const showsOwn = !query.trim() || found.length === 0
  const others = found.filter((app) => !pictured.includes(app))
  return (
    <div className="flex flex-col gap-3">
      {pictured.length > 0 && (
        <ul className="grid grid-cols-1 gap-x-8 gap-y-4 md:grid-cols-2">
          {pictured.map((app) => (
            <li key={app.id} className="relative">
              <StoreAppPicture app={app} there={there} className="aspect-[3/2] object-cover object-top" />
              <AppLine app={app} there={there} only={only} />
            </li>
          ))}
        </ul>
      )}
      {(others.length > 0 || showsOwn) && (
        <ul className="grid grid-cols-1 gap-x-8 md:grid-cols-2">
          {showsOwn && (
            <li className="relative border-b">
              <OwnLine
                detail="Any MCP server"
                onOpen={() => navigator.openOverlay("server", { param: placeKey(first) })}
              />
            </li>
          )}
          {others.map((app) => (
            <li key={app.id} className="relative border-b">
              <AppLine app={app} there={there} only={only} />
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

type AppLineProps = { app: StoreApp; there: Place[]; only: Place | undefined }

/** A press on it, or on its picture, says more. Of several computers the person chooses there. */
function AppLine({ app, there, only }: AppLineProps) {
  const navigator = useAppNavigator()
  const more = () => navigator.openOverlay("store-app", { param: app.id })
  return (
    <Line
      icon={<StoreAppIcon app={app} there={there} size={ROW_MARK} />}
      name={app.name}
      detail={app.what}
      onOpen={more}
    >
      {only && <Get app={app} place={only} more={more} />}
    </Line>
  )
}

function Get({ app, place, more }: { app: StoreApp; place: Place; more: () => void }) {
  const { install, isInstalling } = useInstallApp(app, place)
  const { signIn, isPending } = useServerSignIn(place)
  const server = serverOf(app, place)
  if (server && wantsSignIn(server) && whyNoSignIn(place) === undefined)
    return (
      <Button
        size="sm"
        variant="outline"
        className="relative"
        aria-label={`Sign in to ${app.name}`}
        busy={isPending}
        onClick={() => signIn(server)}
      >
        Sign in
      </Button>
    )
  if (server) return <span className="text-sm text-muted-foreground">{stateOf(server)}</span>
  return (
    <Button
      size="sm"
      variant="outline"
      className="relative"
      aria-label={`Install ${app.name}`}
      busy={isInstalling}
      // A program gets the person's rights, which the dialog says first.
      onClick={app.npm === undefined ? install : more}
    >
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
