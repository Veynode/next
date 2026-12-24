import { type BenchTab, isLocalAddress, type OwnApp } from "@veynode/protocol"
import { AppSticker, fileSticker, Sticker, type StickerKind } from "@veynode/ui"

import { nodes, usePlace } from "../../data/node"
import type { Place } from "../../data/nodes"
import { SessionAppIcon } from "../../shell/AppIcon"
import { ComputerIcon } from "../../shell/ComputerIcon"
import { splitPath } from "./paths"

export const ownApps: Record<OwnApp, { title: string; detail: string; sticker: StickerKind }> = {
  git: { title: "Git", detail: "Changes, commits and branches", sticker: "git" },
}

export type Tab<K extends BenchTab["kind"]> = Extract<BenchTab, { kind: K }>

/** A dev server's port says more than that it is on this computer. */
const hostOf = (url: string) => {
  if (!URL.canParse(url)) return ""
  const { host, port, pathname } = new URL(url)
  return isLocalAddress(url) && port ? `localhost:${port}` : host || pathname
}

/** What a tab of each kind is called, and its icon. What is in it is in `kinds.tsx`: a tab that is dragged does without that. */
const looks: {
  [K in BenchTab["kind"]]: {
    title: (tab: Tab<K>) => string
    sticker: (tab: Tab<K>) => StickerKind | undefined
  }
} = {
  blank: { title: () => "New tab", sticker: () => undefined },
  details: { title: () => "Details", sticker: () => "info" },
  file: { title: ({ path }) => splitPath(path)[0], sticker: ({ path }) => fileSticker(path) },
  files: { title: () => "Files", sticker: () => "folder" },
  desktop: { title: () => "Desktop", sticker: () => "monitor" },
  web: { title: ({ url, title }) => title || hostOf(url) || "Browser", sticker: () => "globe" },
  own: { title: ({ app }) => ownApps[app].title, sticker: ({ app }) => ownApps[app].sticker },
  // Its server's icon: see `TabIcon`.
  app: { title: (tab) => tab.title, sticker: () => undefined },
  chat: { title: (tab) => tab.title, sticker: () => "newChat" },
  terminal: { title: (tab) => tab.title, sticker: () => "terminal" },
}

const lookOf = <K extends BenchTab["kind"]>(tab: Tab<K>) => looks[tab.kind as K]
/** Beside a chat a screen is the one of its computer. In Global, which has those of all of them, it is called as that. */
const isInGlobal = ({ view }: Place, sessionId: string) => view.global?.session.id === sessionId

export function titleOf(sessionId: string, tab: BenchTab): string {
  if (tab.kind === "desktop") {
    const place = nodes.of(sessionId)
    if (isInGlobal(place, sessionId)) return place.name
  }
  return lookOf(tab).title(tab as never)
}

/** A tab's icon. A blank one has none. */
export function TabIcon({ sessionId, tab, size }: { sessionId: string; tab: BenchTab; size: number }) {
  if (tab.kind === "app") return <SessionAppIcon sessionId={sessionId} server={tab.server} size={size} />
  if (tab.kind === "desktop") return <DesktopIcon sessionId={sessionId} size={size} />
  // The page's own as soon as it is known, in the place of the globe.
  if (tab.kind === "web" && tab.icon) return <AppSticker name="" logo={tab.icon} size={size} flat={false} />
  const kind = lookOf(tab).sticker(tab as never)
  return kind && <Sticker kind={kind} size={size} flat={false} />
}

function DesktopIcon({ sessionId, size }: { sessionId: string; size: number }) {
  const place = usePlace(sessionId)
  if (isInGlobal(place, sessionId)) return <ComputerIcon place={place} size={size} />
  return <Sticker kind="monitor" size={size} flat={false} />
}
