import {
  type BenchTab,
  isLocalAddress,
  type McpServerInfo,
  OWN_APPS,
  type OwnApp,
  type OwnApps,
  type Session,
} from "@veynode/protocol"
import { fileSticker, Spinner, Sticker, type StickerKind } from "@veynode/ui"
import type { ComponentType, ReactNode } from "react"

import { SessionAppIcon } from "../../shell/AppIcon"
import { later } from "../../shell/later"
import { AppTab, OwnTab } from "./AppTab"
import { SideChatTab } from "./chat/SideChatTab"
import { DetailsTab } from "./details/DetailsTab"
import { FileTab } from "./file/FileTab"
import { FilesTab } from "./files/FilesTab"
import { splitPath } from "./paths"
import { TerminalTab } from "./terminal/TerminalTab"
import { TerminalTakeover } from "./terminal/TerminalTakeover"

const WebTab = later(
  async () => (await import("./web/WebTab")).WebTab,
  <div className="grid flex-1 place-items-center">
    <Spinner />
  </div>,
)

const ownApps: Record<OwnApp, { title: string; detail: string; sticker: StickerKind }> = {
  git: { title: "Git", detail: "Changes, commits and branches", sticker: "git" },
}

/** What a feature over the bench draws in it. The bench may not import that: the page gets it from its route. */
export type FromAbove = { Desktop: ComponentType<{ session: Session }> }

type Tab<K extends BenchTab["kind"]> = Extract<BenchTab, { kind: K }>

/** A dev server's port says more than that it is on this computer. */
const hostOf = (url: string) => {
  if (!URL.canParse(url)) return ""
  const { host, port, pathname } = new URL(url)
  return isLocalAddress(url) && port ? `localhost:${port}` : host || pathname
}

/** What a tab of each kind is called, and what is in it. */
const table: {
  [K in BenchTab["kind"]]: {
    title: (tab: Tab<K>) => string
    sticker: (tab: Tab<K>) => StickerKind | undefined
    content: (tab: Tab<K>, session: Session, fromAbove: FromAbove) => ReactNode
  }
} = {
  // What it can become is the page's to say.
  blank: { title: () => "New tab", sticker: () => undefined, content: () => null },
  // Never shown: see use-tabs.ts.
  details: {
    title: () => "Details",
    sticker: () => "info",
    content: (_, session) => <DetailsTab key={session.id} session={session} />,
  },
  file: {
    title: ({ path }) => splitPath(path)[0],
    sticker: ({ path }) => fileSticker(path),
    content: ({ id, path }, session) => <FileTab key={`${session.id}-${id}`} session={session} path={path} />,
  },
  files: {
    title: () => "Files",
    sticker: () => "folder",
    content: (_, session) => <FilesTab key={session.id} session={session} />,
  },
  desktop: {
    title: () => "Desktop",
    sticker: () => "monitor",
    content: (_, session, { Desktop }) => <Desktop key={session.id} session={session} />,
  },
  web: {
    title: ({ url, title }) => title || hostOf(url) || "Browser",
    sticker: () => "globe",
    content: (tab, session) => <WebTab key={`${session.id}-${tab.id}`} session={session} tab={tab} />,
  },
  own: {
    title: ({ app }) => ownApps[app].title,
    sticker: ({ app }) => ownApps[app].sticker,
    content: (tab, session) => (
      <OwnTab key={`${session.id}-${tab.app}`} session={session} tab={tab} title={ownApps[tab.app].title} />
    ),
  },
  app: {
    title: (tab) => tab.title,
    // Its server's icon: see `TabIcon`.
    sticker: () => undefined,
    content: (tab, session) => <AppTab key={tab.appId} session={session} tab={tab} />,
  },
  chat: {
    title: (tab) => tab.title,
    sticker: () => "newChat",
    content: (tab, session) => <SideChatTab key={tab.id} session={session} tab={tab} />,
  },
  terminal: {
    title: (tab) => tab.title,
    sticker: () => "terminal",
    content: (tab, session) => (
      <>
        <TerminalTakeover session={session} tabId={tab.id} />
        <TerminalTab key={tab.id} session={session} tab={tab} />
      </>
    ),
  },
}

export type Offer = {
  what: { kind: "terminal" | "chat" | "details" | "files" | "desktop" | "web" } | { kind: "own"; app: OwnApp }
  title: string
  detail: string
  sticker: StickerKind
}
/** An App of a server the person added. The server chose its title, so the page also says whose it is. */
export type AppOffer = { kind: "entry"; server: string; tool: string; title: string }

const sideChat: Offer = {
  what: { kind: "chat" },
  title: "Side chat",
  detail: "Ask without disturbing the work",
  sticker: "newChat",
}

const desktop: Offer = {
  what: { kind: "desktop" },
  title: "Desktop",
  detail: "The screen of the same computer",
  sticker: "monitor",
}

const web: Offer = {
  what: { kind: "web" },
  title: "Browser",
  detail: "Web pages as that computer has them",
  sticker: "globe",
}

/**
 * What a blank page can become. A side chat needs an agent, a desktop one that can be shown here, and an older Veynode on
 * the session's computer has no pages.
 */
export const offered = (
  installed: OwnApps,
  { hasAgent, hasDesktop, hasWeb }: { hasAgent: boolean; hasDesktop: boolean; hasWeb: boolean },
): Offer[] => [
  { what: { kind: "details" }, title: "Details", detail: "Folder, tasks and outputs", sticker: "info" },
  { what: { kind: "files" }, title: "Files", detail: "What is in the folder", sticker: "folder" },
  { what: { kind: "terminal" }, title: "Terminal", detail: "A shell in the same folder", sticker: "terminal" },
  ...(hasWeb ? [web] : []),
  ...(hasDesktop ? [desktop] : []),
  ...(hasAgent ? [sideChat] : []),
  ...OWN_APPS.filter((app) => installed[app]).map((app) => ({ what: { kind: "own" as const, app }, ...ownApps[app] })),
]

/**
 * And the Apps that can be opened without an agent's call, by what their servers say of them. The others are opened
 * from their place in the conversation. Without an agent there is no conversation they could belong to.
 */
export const offeredApps = (servers: McpServerInfo[], hasAgent: boolean): AppOffer[] =>
  servers.flatMap(({ name, status, switchedOff, entries = [] }) =>
    hasAgent && !switchedOff && status !== "sign_in"
      ? entries.map((entry) => ({ kind: "entry" as const, server: name, ...entry }))
      : [],
  )

const rowOf = <K extends BenchTab["kind"]>(tab: Tab<K>) => table[tab.kind as K]
export const titleOf = (tab: BenchTab): string => rowOf(tab).title(tab as never)
export const contentOf = (tab: BenchTab, session: Session, fromAbove: FromAbove): ReactNode =>
  rowOf(tab).content(tab as never, session, fromAbove)

/** A tab's icon. A blank one has none. */
export function TabIcon({ sessionId, tab, size }: { sessionId: string; tab: BenchTab; size: number }) {
  if (tab.kind === "app") return <SessionAppIcon sessionId={sessionId} server={tab.server} size={size} />
  const kind = rowOf(tab).sticker(tab as never)
  return kind && <Sticker kind={kind} size={size} flat={false} />
}
