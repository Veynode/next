import { computerMentionOf, type Mention, serverKey } from "@veynode/protocol"
import { Sticker } from "@veynode/ui"

import { nodes, useNodes, useOfSession, usePlaceAt } from "../../../data/node"
import { AgentIcon } from "../../../shell/AgentIcon"
import { SessionAppIcon } from "../../../shell/AppIcon"
import { DesktopAppIcon } from "./DesktopAppIcon"
import { ComputerIcon } from "../../../shell/ComputerIcon"
import { TabIcon } from "../look"

/** `beside`: the chat that has the tabs. */
type Props = { mention: Mention; beside: string; size: number }

/** The icon of what was named after an @ when it was sent. What is gone since then has that of its kind. */
export function MentionIcon({ mention, beside, size }: Props) {
  const { kind, name, of, on } = mention
  if (kind === "server") return <SessionAppIcon sessionId={beside} server={serverKey(of ?? name, on)} size={size} />
  if (kind === "chat") return <AgentIcon agent={of} size={size} />
  if (kind === "computer") return <NamedComputer name={name} on={on} size={size} />
  if (kind === "app" && on !== undefined) return <NamedElsewhere id={of} on={on} size={size} />
  if (kind === "app") return <DesktopAppIcon place={nodes.of(beside)} id={of ?? ""} size={size} />
  if (kind === "web") return <NamedPage tabId={of} beside={beside} size={size} />
  return <Sticker kind={kind === "desktop" ? "monitor" : "terminal"} size={size} flat={false} />
}

function NamedComputer({ name, on, size }: { name: string; on: string | undefined; size: number }) {
  const { places } = useNodes()
  const known = usePlaceAt(on)
  const place = on === undefined ? places.find((one) => computerMentionOf(one.name)?.toLowerCase() === name) : known
  return place ? <ComputerIcon place={place} size={size} /> : <Sticker kind="monitor" size={size} flat={false} />
}

function NamedElsewhere({ id, on, size }: { id: string | undefined; on: string; size: number }) {
  const place = usePlaceAt(on)
  if (!place || id === undefined) return <Sticker kind="monitor" size={size} flat={false} />
  return <DesktopAppIcon place={place} id={id} size={size} />
}

function NamedPage({ tabId, beside, size }: { tabId: string | undefined; beside: string; size: number }) {
  const tab = useOfSession(beside, (view) => view.state.bench.tabs).find(({ id }) => id === tabId)
  return tab ? <TabIcon sessionId={beside} tab={tab} size={size} /> : <Sticker kind="globe" size={size} flat={false} />
}
