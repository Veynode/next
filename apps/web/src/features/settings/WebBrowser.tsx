import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { AUTO_ENGINE, engineOf, isLocalAddress, isOfSite, OWN_ENGINE, type WebEngines } from "@veynode/protocol"
import {
  Button,
  DropdownMenuItem,
  Progress,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  useMediaQuery,
} from "@veynode/ui"
import { AppWindowIcon, CookieIcon, DownloadIcon, GlobeIcon } from "lucide-react"
import { useState } from "react"

import type { Place } from "../../data/nodes"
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
  if (!webEngines)
    return (
      <Rows>
        <Row
          icon={<GlobeIcon />}
          name="Browser"
          problem="Older version"
          reason="Update Veynode there to see web pages."
        />
      </Rows>
    )
  const { own, found } = webEngines
  const { engine } = config.web
  const auto = nameOf(webEngines, engineOf(webEngines, { engine: AUTO_ENGINE }))
  const choices = [
    { id: AUTO_ENGINE, name: `Automatic (${auto})` },
    ...(own.isInstalled ? [{ id: OWN_ENGINE, name: "Veynode" }] : []),
    ...found,
  ]
  // One that was chosen and is not there any more.
  const isThere = choices.some(({ id }) => id === engine)
  return (
    <Rows>
      <Row
        icon={<GlobeIcon />}
        name="Shows web pages"
        problem={!isThere && "Not there"}
        reason="It is not on this computer any more. Another one shows the pages until then."
      >
        {found.length > 0 || own.isInstalled ? (
          <Select
            value={isThere ? engine : AUTO_ENGINE}
            items={choices.map(({ id, name }) => ({ value: id, label: name }))}
            onValueChange={(engine) => engine && set.mutate({ web: { engine } })}
          >
            <SelectTrigger aria-label="Shows web pages">
              <SelectValue />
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
      <OwnBrowser place={place} own={own} />
      {isHere && own.isInstalled && hasDesktop !== false && !windowBridge() && (
        <Row icon={<AppWindowIcon />} name="Veynode in a window" detail="Or type vn desktop">
          <Button size="sm" variant="outline" disabled={open.isPending} onClick={() => open.mutate({})}>
            Open
          </Button>
        </Row>
      )}
      <ClearData place={place} />
    </Rows>
  )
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
      detail={own.isInstalled ? "Electron" : `Electron, ${Math.round(own.bytes / 1e6)} MB`}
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

function ClearData({ place }: { place: Place }) {
  const [asks, setAsks] = useState(false)
  const phone = useMediaQuery("(max-width: 767px)")
  const queries = useQueryClient()
  const clear = useMutation({
    ...nodeMutation("web/clear", place.node),
    onSuccess: () => queries.setQueryData(sitesQuery(place).queryKey, { sites: [] }),
    onSettled: () => setAsks(false),
  })
  return (
    <Row icon={<CookieIcon />} name="Cookies and site data" detail={phone ? undefined : "Signs you out of every site"}>
      <Button
        size="sm"
        variant={asks ? "destructive" : "outline"}
        disabled={clear.isPending || clear.isSuccess}
        onBlur={() => setAsks(false)}
        onClick={() => (asks ? clear.mutate({}) : setAsks(true))}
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
  return (
    <Section name="Sites" note="They may know who you are">
      <Rows>
        {all.map((site) => (
          <Site key={site} place={place} site={site} hasSomething={data.sites.includes(site)} />
        ))}
      </Rows>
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
