import { keepPreviousData, useQuery } from "@tanstack/react-query"
import type { AgentComposer } from "@veynode/chat"
import {
  type BenchTab,
  chatMentionOf,
  COMPOSER_PROTOCOL,
  computerMentionOf,
  DESKTOP_MENTION,
  mentionOf,
  OTHERS_PROTOCOL,
} from "@veynode/protocol"
import { Sticker } from "@veynode/ui"
import { type ComponentProps, useMemo, useState } from "react"

import { useNodes } from "../../../data/node"
import type { Place } from "../../../data/nodes"
import { AgentIcon } from "../../../shell/AgentIcon"
import { AppIcon } from "../../../shell/AppIcon"
import { ComputerIcon } from "../../../shell/ComputerIcon"
import { TabIcon } from "../look"
import { splitPath } from "../paths"
import { foundQuery, listingQuery } from "../queries"
import { withFolders } from "./mention-paths"

type Mentions = NonNullable<ComponentProps<typeof AgentComposer>["mentions"]>

const SIZE = 20
/** Of those not used for longer nobody knows the name. */
const MOST_CHATS = 100

/**
 * What can be named with an @ in a chat: its Apps and MCP servers, its terminals and web pages, the computer's screen
 * and the other computers, the other chats on it, and the files of its folder. The node tells the agent what a name is
 * (`acp/mentions.ts`). `sessionId`: also of a chat to be, once there is one. `beside`: the chat that has the tabs.
 */
export function useMentions(
  place: Place,
  sessionId: string | undefined,
  { tabs, beside }: { tabs: BenchTab[]; beside: string } | { tabs?: undefined; beside?: undefined } = {},
  isSide = false,
): Mentions {
  const { node, view } = place
  const [words, setWords] = useState<string>()
  const { data: found } = useQuery({
    ...foundQuery(sessionId ?? "", words ?? "", node),
    enabled: sessionId !== undefined && Boolean(words),
    placeholderData: keepPreviousData,
  })
  const { data: top } = useQuery({
    ...listingQuery(sessionId ?? "", [""], node),
    enabled: sessionId !== undefined && words === "",
  })
  const paths = useMemo(() => {
    if (words === undefined) return []
    if (words) return withFolders(found?.paths ?? [], words)
    const entries = top?.folders[0]?.entries ?? []
    return entries.flatMap(({ name, folder, ignored }) => (ignored ? [] : [folder ? `${name}/` : name]))
  }, [words, found, top])

  const { servers, config } = view
  const { places } = useNodes()
  const offered: Mentions["offered"] = servers
    .filter(({ status, switchedOff }) => !switchedOff && status !== "sign_in" && status !== "failed")
    .map(({ name, entries = [] }) => ({
      name,
      detail: entries.length > 0 ? "App" : "MCP server",
      icon: <AppIcon place={place} server={name} size={SIZE} />,
    }))
  for (const tab of tabs ?? []) {
    const name = mentionOf(tab)
    // The agent gets all of that name.
    if (!name || offered.some((one) => one.name === name)) continue
    const icon = <TabIcon sessionId={beside!} tab={tab} size={SIZE} />
    offered.push({ name, detail: tab.kind === "web" ? "Web page" : "Terminal", icon })
  }
  if (config.computerUse && !isSide)
    offered.push({
      name: DESKTOP_MENTION,
      detail: "Apps on the computer's screen",
      icon: <Sticker kind="monitor" size={SIZE} flat={false} />,
    })
  for (const other of isSide ? [] : places) {
    const name = computerMentionOf(other.name)
    const { status, protocol, hasDesktop, config: its } = other.view
    const isReady = status === "online" && protocol >= OTHERS_PROTOCOL && hasDesktop !== false && its.computerUse
    if (!name || other.id === place.id || !isReady || offered.some((one) => one.name === name)) continue
    offered.push({ name, detail: "Another computer", icon: <ComputerIcon place={other} size={SIZE} /> })
  }
  const { sessions } = view
  const chats = useMemo(() => {
    const all = new Map<string, Mentions["chats"][number]>()
    for (const chat of sessions.toSorted((a, b) => b.updatedAt - a.updatedAt)) {
      const name = chatMentionOf(chat)
      if (!name || chat.id === sessionId || chat.archivedAt !== undefined || all.has(name)) continue
      const detail = chat.noFolder ? "Chat" : `Chat in ${splitPath(chat.cwd)[0]}`
      all.set(name, { name, detail, icon: <AgentIcon agent={chat.agent} size={SIZE} /> })
      if (all.size === MOST_CHATS) break
    }
    return [...all.values()]
  }, [sessions, sessionId])
  // An older node does not tell the agent what a name is. The path of a file says it by itself.
  const isTold = view.protocol >= COMPOSER_PROTOCOL
  return { offered: isTold ? offered : [], chats: isTold ? chats : [], paths, onSearch: setWords }
}
