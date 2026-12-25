import { useQuery } from "@tanstack/react-query"
import { computerMentionOf, elsewhereMentionOf, type Mention, serverKey } from "@veynode/protocol"
import { Sticker } from "@veynode/ui"

import { nodes, useNodes, useOfSession, usePlaceAt } from "../../../data/node"
import type { Place } from "../../../data/nodes"
import { AgentIcon } from "../../../shell/AgentIcon"
import { AppIcon, SessionAppIcon } from "../../../shell/AppIcon"
import { DesktopAppIcon } from "./DesktopAppIcon"
import { ComputerIcon } from "../../../shell/ComputerIcon"
import { TabIcon } from "../look"
import { appsQuery } from "../queries"

/** `beside`: the chat that has the tabs. */
type Props = { mention: Mention; beside: string; size: number }

/** The icon of what was named after an @ when it was sent. What is gone since then has that of its kind. */
export function MentionIcon({ mention, beside, size }: Props) {
  const { kind, name, of, on } = mention
  if (kind === "server") return <SessionAppIcon sessionId={beside} server={serverKey(of ?? name, on)} size={size} />
  if (kind === "chat") return <AgentIcon agent={of} size={size} />
  if (kind === "computer") return <NamedComputer name={name} size={size} />
  if (kind === "app" && on !== undefined) return <NamedElsewhere mention={mention} on={on} size={size} />
  if (kind === "app") return <DesktopAppIcon place={nodes.of(beside)} id={of ?? ""} size={size} />
  if (kind === "web") return <NamedPage tabId={of} beside={beside} size={size} />
  return <Sticker kind={kind === "desktop" ? "monitor" : "terminal"} size={size} flat={false} />
}

function NamedComputer({ name, size }: { name: string; size: number }) {
  const place = useNodes().places.find((one) => computerMentionOf(one.name)?.toLowerCase() === name)
  return place ? <ComputerIcon place={place} size={size} /> : <Sticker kind="monitor" size={size} flat={false} />
}

function NamedElsewhere({ mention: { name, of }, on, size }: { mention: Mention; on: string; size: number }) {
  const place = usePlaceAt(on)
  if (!place) return <Sticker kind="monitor" size={size} flat={false} />
  if (of !== undefined) return <DesktopAppIcon place={place} id={of} size={size} />
  return <Unheard place={place} name={name} size={size} />
}

/** That computer had yet to say what it is when it was named: it may be known by now. */
function Unheard({ place, name, size }: { place: Place; name: string; size: number }) {
  const isIt = (one: { name: string }) => elsewhereMentionOf(one.name, place.name)?.toLowerCase() === name
  const server = place.view.servers.find(isIt)
  const isThere = place.view.status === "online"
  const { data: apps } = useQuery({
    ...appsQuery(place),
    enabled: isThere && !server,
    staleTime: Number.POSITIVE_INFINITY,
  })
  if (server) return <AppIcon place={place} server={server.name} size={size} />
  const app = apps?.find(isIt)
  return app ? (
    <DesktopAppIcon place={place} id={app.id} size={size} />
  ) : (
    <Sticker kind="monitor" size={size} flat={false} />
  )
}

function NamedPage({ tabId, beside, size }: { tabId: string | undefined; beside: string; size: number }) {
  const tab = useOfSession(beside, (view) => view.state.bench.tabs).find(({ id }) => id === tabId)
  return tab ? <TabIcon sessionId={beside} tab={tab} size={size} /> : <Sticker kind="globe" size={size} flat={false} />
}
