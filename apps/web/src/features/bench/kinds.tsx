import { type BenchTab, OWN_APPS, type Config, type OwnApp, type Session } from "@veynode/protocol"
import { Spinner, type StickerKind } from "@veynode/ui"
import type { ComponentType, ReactNode } from "react"

import { later } from "../../shell/later"
import { AppTab, OwnTab } from "./AppTab"
import { SideChatTab } from "./chat/SideChatTab"
import { DetailsTab } from "./details/DetailsTab"
import { FileTab } from "./file/FileTab"
import { FilesTab } from "./files/FilesTab"
import { ownApps, type Tab } from "./look"
import { SignInTab } from "./SignInTab"
import { TabTakeover } from "./TabTakeover"
import { TerminalTab } from "./terminal/TerminalTab"

const WebTab = later(
  async () => (await import("./web/WebTab")).WebTab,
  <div className="grid flex-1 place-items-center">
    <Spinner />
  </div>,
)

/** What a feature over the bench draws in it. The bench may not import that: the page gets it from its route. */
export type FromAbove = { Desktop: ComponentType<{ session: Session; screen?: Tab<"screen"> }> }

/** What is in a tab of each kind. What it is called is in `look.tsx`. */
const contents: { [K in BenchTab["kind"]]: (tab: Tab<K>, session: Session, fromAbove: FromAbove) => ReactNode } = {
  // What it can become is the page's to say.
  blank: () => null,
  details: (_, session) => <DetailsTab key={session.id} session={session} />,
  file: ({ id, path }, session) => <FileTab key={`${session.id}-${id}`} session={session} path={path} isTab />,
  files: (_, session) => <FilesTab key={session.id} session={session} />,
  desktop: (_, session, { Desktop }) => <Desktop key={session.id} session={session} />,
  screen: (tab, session, { Desktop }) => <Desktop key={`${session.id}-${tab.id}`} session={session} screen={tab} />,
  web: (tab, session) => (
    <>
      <TabTakeover session={session} tabId={tab.id} />
      {tab.signIn && <SignInTab session={session} tab={tab} signIn={tab.signIn} />}
      {(!tab.signIn || tab.signIn.is === "going") && (
        <WebTab key={`${session.id}-${tab.id}`} session={session} tab={tab} />
      )}
    </>
  ),
  own: (tab, session) => (
    <OwnTab key={`${session.id}-${tab.app}`} session={session} tab={tab} title={ownApps[tab.app].title} />
  ),
  app: (tab, session) => <AppTab key={tab.appId} session={session} tab={tab} />,
  chat: (tab, session) => <SideChatTab key={tab.id} session={session} tab={tab} />,
  terminal: (tab, session) => (
    <>
      <TabTakeover session={session} tabId={tab.id} />
      <TerminalTab key={tab.id} session={session} tab={tab} />
    </>
  ),
}

export const contentOf = (tab: BenchTab, session: Session, fromAbove: FromAbove): ReactNode =>
  contents[tab.kind](tab as never, session, fromAbove)

export type Offer = {
  what:
    | { kind: "terminal" | "chat" | "details" | "files" | "desktop" | "web" }
    | { kind: "own"; app: OwnApp }
    | { kind: "screen"; of: string; name: string }
  title: string
  sticker: StickerKind
}

const sideChat: Offer = {
  what: { kind: "chat" },
  title: "Side chat",
  sticker: "newChat",
}

const desktop: Offer = {
  what: { kind: "desktop" },
  title: "Desktop",
  sticker: "monitor",
}

const web: Offer = {
  what: { kind: "web" },
  title: "Browser",
  sticker: "globe",
}

const terminal: Offer = {
  what: { kind: "terminal" },
  title: "Terminal",
  sticker: "terminal",
}

/** The screen of another computer beside a chat. `of`: its Global. */
export const screenOf = (of: string, name: string): Offer => ({ ...desktop, what: { kind: "screen", of, name } })

/** What a blank page of Global can become, besides an App. */
export const offeredAlone = ({ hasDesktop, hasWeb }: { hasDesktop: boolean; hasWeb: boolean }): Offer[] => [
  terminal,
  ...(hasWeb ? [web] : []),
  ...(hasDesktop ? [desktop] : []),
]

/**
 * What a blank page can become. A side chat needs an agent, a desktop one that can be shown here, and pages
 * something there that shows them.
 */
export const offered = (
  config: Pick<Config, OwnApp>,
  { hasAgent, hasDesktop, hasWeb }: { hasAgent: boolean; hasDesktop: boolean; hasWeb: boolean },
): Offer[] => [
  { what: { kind: "details" }, title: "Details", sticker: "info" },
  { what: { kind: "files" }, title: "Files", sticker: "folder" },
  ...OWN_APPS.filter((app) => config[app]).map((app) => ({ what: { kind: "own" as const, app }, ...ownApps[app] })),
  terminal,
  ...(hasWeb ? [web] : []),
  ...(hasDesktop ? [desktop] : []),
  ...(hasAgent ? [sideChat] : []),
]
