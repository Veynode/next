import { AppSticker, Button, ROW_MARK, Spinner } from "@veynode/ui"

import { useNodes } from "../../data/node"
import { type Place, placeKey } from "../../data/nodes"
import { useAppNavigator } from "../../navigation"
import { AppIcon } from "../../shell/AppIcon"
import { NotConnected } from "../../shell/NotConnected"
import { foundApps, serverOf, stateOf, type StoreApp } from "./apps"
import { Line, OwnLine } from "./parts"
import { useInstallApp } from "./use-install-app"

/** The MCP Apps of the Marketplace. Those with a picture come first. */
export function AppShelf({ query }: { query: string }) {
  const navigator = useAppNavigator()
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
    </div>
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
