import { AppSticker, Button, Spinner } from "@veynode/ui"
import { PlusIcon } from "lucide-react"

import { useNodes } from "../../data/node"
import { type Place, placeKey } from "../../data/nodes"
import { useAppNavigator } from "../../navigation"
import { AppIcon } from "../../shell/AppIcon"
import { NotConnected } from "../../shell/NotConnected"
import { foundApps, serverOf, stateOf, type StoreApp } from "./apps"
import { useInstallApp } from "./use-install-app"

/** The MCP Apps of the Store. Those with a picture come first. */
export function AppShelf({ query }: { query: string }) {
  const there = useNodes().places.filter(({ view }) => view.status === "online")
  const [first] = there
  if (!first) return <NotConnected />
  const only = there.length === 1 ? first : undefined
  const found = foundApps(query)
  const pictured = found.filter(({ picture }) => picture)
  // It is also what is left when no other is found.
  const showsOwn = !query.trim() || found.length === 0
  const others = found.filter(({ picture }) => !picture)
  return (
    <div className="flex flex-col gap-3">
      {pictured.length > 0 && (
        <ul className="grid grid-cols-1 gap-x-8 gap-y-4 md:grid-cols-2">
          {pictured.map((app) => (
            <li key={app.id} className="relative">
              <img
                src={app.picture}
                alt=""
                width={1014}
                height={660}
                className="aspect-[3/2] w-full rounded-lg border object-cover object-top"
              />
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
    </div>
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
  const server = serverOf(app, place)
  if (server) return <span className="text-sm text-muted-foreground">{stateOf(server)}</span>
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

/** What its server gives once a computer has it. Before that nobody has asked it. */
export function StoreAppIcon({ app, there, size }: { app: StoreApp; there: Place[]; size: number }) {
  const place = there.find((one) => serverOf(app, one))
  const server = place && serverOf(app, place)
  if (!server) return <AppSticker name={app.name} logo={app.logo} size={size} flat={false} />
  return <AppIcon place={place} server={server.name} size={size} />
}
