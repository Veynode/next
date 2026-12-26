import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import {
  AUTO_ENGINE,
  engineOf,
  GUARDS_BROWSERS,
  isLocalAddress,
  isOfSite,
  LINK_PAGE,
  OWN_ENGINE,
  type WebEngines,
  type WebLink,
  YOURS_ENGINE,
} from "@veynode/protocol"
import {
  Button,
  DropdownMenuItem,
  Progress,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Switch,
  useIsMobile,
} from "@veynode/ui"
import { AppWindowIcon, CookieIcon, DownloadIcon, GlobeIcon, LayoutGridIcon, LinkIcon } from "lucide-react"
import { useState } from "react"

import { type Place, yoursAt } from "../../data/nodes"
import { nodeMutation } from "../../data/queries"
import { windowBridge } from "../../data/web"
import { PerComputer } from "./PerComputer"
import { sitesQuery } from "./queries"
import { Row, RowActions, Rows, Section } from "./Rows"

/** What shows the web pages of the tabs beside the chats, on each computer. */
export function WebBrowser() {
  return (
    <PerComputer>
      {(place) => (
        <div className="flex flex-col gap-3">
          <Browser place={place} />
          <Sites place={place} />
        </div>
      )}
    </PerComputer>
  )
}

const nameOf = ({ found }: WebEngines, id: string | undefined) =>
  id === OWN_ENGINE ? "Veynode" : (found.find((one) => one.id === id)?.name ?? "None")

function Browser({ place }: { place: Place }) {
  const { isHere, node, view } = place
  const { webEngines, config, hasDesktop } = view
  const set = useMutation(nodeMutation("config/set", node))
  const open = useMutation(nodeMutation("window/open", node))
  const put = useMutation(nodeMutation("window/place", node))
  if (!webEngines) return null
  const { own, found } = webEngines
  const { engine } = config.web
  const automatic = engineOf(webEngines, { engine: AUTO_ENGINE })
  const auto = nameOf(webEngines, automatic)
  const yours = yoursAt(place)
  // Where Veynode has none of its own yet, it starts one that is installed, without what the person has in theirs.
  const isEmpty = found.some(({ id }) => id === automatic)
  const choices = [
    { id: AUTO_ENGINE, name: `Automatic (${isEmpty ? "empty " : ""}${auto})` },
    ...(own.isInstalled ? [{ id: OWN_ENGINE, name: "Veynode" }] : []),
    ...found.map(({ id, name }) => ({ id: YOURS_ENGINE + id, name: `Your ${name}` })),
    // As it was chosen in an earlier version.
    ...found
      .filter(({ id, onlyYours }) => id === engine && !onlyYours)
      .map(({ id, name }) => ({ id, name: `Empty ${name}` })),
  ]
  // One that was chosen and is not there any more.
  const isThere = choices.some(({ id }) => id === engine)
  const chosen = isThere ? engine : AUTO_ENGINE
  return (
    <Rows>
      <Row
        icon={<GlobeIcon />}
        name="Web pages"
        detail={
          yours ? "With your sign-ins there" : chosen === AUTO_ENGINE && automatic && (isEmpty ? `Empty ${auto}` : auto)
        }
        problem={!isThere && "Not there"}
        reason="It is not on this computer any more. Another one shows the pages until then."
      >
        {found.length > 0 || own.isInstalled ? (
          <Select value={chosen} onValueChange={(engine) => engine && set.mutate({ web: { engine } })}>
            <SelectTrigger aria-label="Shows web pages" className="max-w-44">
              {/* Which one that is stands under the row's name: a phone has no room for both here. */}
              <SelectValue>
                {(value: string) => (
                  <span className="truncate">
                    {value === AUTO_ENGINE ? "Automatic" : choices.find(({ id }) => id === value)?.name}
                  </span>
                )}
              </SelectValue>
            </SelectTrigger>
            <SelectContent align="end" className="w-auto max-w-(--available-width) min-w-(--anchor-width)">
              {choices.map(({ id, name }) => (
                <SelectItem key={id} value={id}>
                  {name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        ) : (
          <span className="text-muted-foreground">None</span>
        )}
      </Row>
      {yours && <YourBrowser place={place} name={yours.name} />}
      <OwnBrowser place={place} own={own} />
      {isHere && own.isInstalled && hasDesktop !== false && !windowBridge() && (
        <Row icon={<AppWindowIcon />} name="Veynode in a window" detail="Or type vn desktop">
          <Button size="sm" variant="outline" disabled={open.isPending} onClick={() => open.mutate({})}>
            Open
          </Button>
        </Row>
      )}
      {isHere && own.isInstalled && own.isPlaced !== undefined && (
        <Row icon={<LayoutGridIcon />} name="With your other apps" detail="Open Veynode without a command">
          <Switch
            aria-label="Veynode with your other apps"
            checked={own.isPlaced}
            disabled={put.isPending}
            onCheckedChange={(on) => put.mutate({ on })}
          />
        </Row>
      )}
      <ClearData place={place} />
    </Rows>
  )
}

/** The connection with the person's own browser, which asks them for it. */
function YourBrowser({ place, name }: { place: Place; name: string }) {
  const connect = useMutation(nodeMutation("web/link", place.node))
  const { link } = place.view.webEngines ?? {}
  const where = place.isHere ? "this computer" : place.name
  const details: { [state in WebLink | "none"]?: string } = {
    none: "Not connected yet",
    asks: `Allow it in ${name}`,
    on: "Connected",
  }
  return (
    <Row
      icon={<LinkIcon />}
      name="Connection"
      detail={details[link ?? "none"]}
      problem={link === "off" ? "Off" : link === "refused" && "Refused"}
      reason={
        link === "off"
          ? `Open ${name} on ${where}. If it is open, go to ${LINK_PAGE} in it and switch on “Allow remote debugging for this browser instance”.`
          : `${name} asked whether Veynode may connect, and nobody allowed it.`
      }
    >
      <Button
        size="sm"
        variant="outline"
        disabled={connect.isPending || link === "asks"}
        onClick={() => connect.mutate({ on: link !== "on" })}
      >
        {link === "on" ? "Disconnect" : "Connect"}
      </Button>
    </Row>
  )
}

/** Says also how much of it is here, as a bar that hardly moves looks as if nothing came. */
const sizeOf = ({ bytes, coming }: WebEngines["own"]) => {
  const all = `${Math.round(bytes / 1e6)} MB`
  return coming === undefined ? all : `${Math.round((bytes * coming) / 1e6)} of ${all}`
}

/** Electron: it comes when somebody wants it, and goes again. */
function OwnBrowser({ place, own }: { place: Place; own: WebEngines["own"] }) {
  const install = useMutation(nodeMutation("web/install", place.node))
  const remove = useMutation(nodeMutation("web/uninstall", place.node))
  const isComing = own.coming !== undefined
  // It is the ground this page stands on.
  const isInUse = place.isHere && windowBridge() !== undefined
  return (
    <Row
      icon={<DownloadIcon />}
      name="Veynode's browser"
      detail={own.isInstalled && !isComing ? "Electron" : `Electron, ${sizeOf(own)}`}
    >
      {isComing ? (
        <Progress aria-label="Installing" value={Math.round((own.coming ?? 0) * 100)} className="w-24" />
      ) : own.isInstalled ? (
        !isInUse && (
          <Button size="sm" variant="outline" disabled={remove.isPending} onClick={() => remove.mutate({})}>
            Remove
          </Button>
        )
      ) : (
        <Button size="sm" variant="outline" disabled={install.isPending} onClick={() => install.mutate({})}>
          Install
        </Button>
      )}
    </Row>
  )
}

/** The second press of a double click is no answer. */
const TWICE_MS = 600

function ClearData({ place }: { place: Place }) {
  /** Since when it asks whether it should. */
  const [asked, setAsked] = useState<number>()
  const asks = asked !== undefined
  const phone = useIsMobile()
  const queries = useQueryClient()
  const clear = useMutation({
    ...nodeMutation("web/clear", place.node),
    onSuccess: () => queries.setQueryData(sitesQuery(place).queryKey, { sites: [] }),
    onSettled: () => setAsked(undefined),
  })
  const yours = yoursAt(place)
  // The person's own browser is theirs to clear.
  const detail = yours ? `Not those of your ${yours.name}` : phone && !asks ? undefined : "Signs you out of every site"
  return (
    <Row icon={<CookieIcon />} name="Cookies and site data" detail={detail}>
      <Button
        size="sm"
        variant={asks ? "destructive" : "outline"}
        disabled={clear.isPending || clear.isSuccess}
        onBlur={() => setAsked(undefined)}
        onClick={({ timeStamp: now }) => {
          if (!asks) setAsked(now)
          else if (now - asked >= TWICE_MS) clear.mutate({})
        }}
      >
        {clear.isSuccess ? "Cleared" : asks ? "Clear all" : "Clear"}
      </Button>
    </Row>
  )
}

/** Where the person is signed in, as far as anybody can tell that from outside. */
function Sites({ place }: { place: Place }) {
  const { data } = useQuery(sitesQuery(place))
  // One that the person keeps from agents stays here without a sign-in too, or they could not take that back.
  const all = [...new Set([...(data?.sites ?? []), ...(place.view.config.web.closedToAgents ?? [])])].sort()
  if (!data || all.length === 0) return null
  const yours = yoursAt(place)
  return (
    <Section name="Sites" note={yours ? "In Veynode's browser" : "They may know who you are"}>
      <Rows>
        {all.map((site) => (
          <Site key={site} place={place} site={site} hasSomething={data.sites.includes(site)} />
        ))}
      </Rows>
      {place.view.config.web.closedToAgents.length > 0 && place.view.protocol >= GUARDS_BROWSERS && (
        <p className="px-3 pt-1 text-sm text-muted-foreground">
          What you keep from agents, computer use leaves alone too, where the browser shows its address.
        </p>
      )}
    </Section>
  )
}

function Site({ place, site, hasSomething }: { place: Place; site: string; hasSomething: boolean }) {
  const { node, view } = place
  const { closedToAgents } = view.config.web
  const queries = useQueryClient()
  const set = useMutation(nodeMutation("config/set", node))
  const signOut = useMutation({
    ...nodeMutation("web/sign_out", node),
    // Not asked again: one that is open somewhere may keep something new at once, of nobody in particular.
    onSuccess: () =>
      queries.setQueryData(
        sitesQuery(place).queryKey,
        (was) => was && { sites: was.sites.filter((one) => one !== site) },
      ),
  })
  // An agent sees the pages of this computer without a question: it is what builds them.
  const isOurs = isLocalAddress(`http://${site}`)
  const isClosed = closedToAgents.some((one) => isOfSite(site, one))
  const close = () => [...closedToAgents.filter((one) => !isOfSite(one, site)), site]
  const open = () => closedToAgents.filter((one) => !isOfSite(site, one))
  return (
    <Row
      icon={<GlobeIcon />}
      name={site}
      detail={isOurs ? undefined : isClosed ? "Kept from agents" : "Agents ask you in each chat"}
    >
      <RowActions of={site}>
        {!isOurs && (
          <DropdownMenuItem onClick={() => set.mutate({ web: { closedToAgents: isClosed ? open() : close() } })}>
            {isClosed ? "Let agents ask" : "Keep from agents"}
          </DropdownMenuItem>
        )}
        {hasSomething && (
          <DropdownMenuItem variant="destructive" disabled={signOut.isPending} onClick={() => signOut.mutate({ site })}>
            Sign out
          </DropdownMenuItem>
        )}
      </RowActions>
    </Row>
  )
}
