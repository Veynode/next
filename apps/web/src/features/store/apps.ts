import type { McpServerInfo, Params } from "@veynode/protocol"

import { BASE } from "../../data/hosted"
import type { Place } from "../../data/nodes"

/** An MCP App that the Marketplace has. Each was tried in Veynode before it came in here. */
export type StoreApp = {
  id: string
  /** Also what its server is called, once it is there. */
  name: string
  by: string
  /** What it is for, in a few words. */
  what: string
  website: string
  license?: string
  /** The icon its server gives, in `public/store`: the shelf has it before any computer does. */
  logo?: string
  /** 1014 by 660, in `public/store`. */
  picture?: string
  /** What the computer has to have for it. */
  needs?: string
} & (
  | { /** The npm package, which runs on the computer. */ npm: string; url?: never }
  | { /** Where its service is. */ url: string; npm?: never }
)

export const apps: StoreApp[] = [
  {
    id: "ios-simulator",
    name: "iOS Simulator",
    by: "Veynode",
    what: "The simulators of Xcode",
    website: "https://github.com/Veynode/ios-simulator-mcp-app",
    license: "MIT",
    logo: `${BASE}store/ios.svg`,
    picture: `${BASE}store/ios.webp`,
    needs: "A Mac with Xcode, Node.js 22",
    npm: "@veynode/ios-simulator-mcp-app",
  },
  {
    id: "android-simulator",
    name: "Android Simulator",
    by: "Veynode",
    what: "Emulators and connected phones",
    website: "https://github.com/Veynode/android-simulator-mcp-app",
    license: "MIT",
    logo: `${BASE}store/android.svg`,
    picture: `${BASE}store/android.webp`,
    needs: "Android's SDK, Node.js 22",
    npm: "@veynode/android-simulator-mcp-app",
  },
  {
    id: "drawio",
    name: "draw.io",
    by: "draw.io",
    what: "Diagrams",
    website: "https://www.drawio.com",
    url: "https://mcp.draw.io/mcp",
  },
  {
    id: "excalidraw",
    name: "Excalidraw",
    by: "Excalidraw",
    what: "Sketches that look drawn by hand",
    website: "https://excalidraw.com",
    url: "https://mcp.excalidraw.com/mcp",
  },
  {
    id: "tldraw",
    name: "tldraw",
    by: "tldraw",
    what: "A whiteboard",
    website: "https://www.tldraw.com",
    url: "https://tldraw-mcp-app.tldraw.workers.dev/mcp",
  },
]

export const configOf = (app: StoreApp): Params<"server/add">["config"] =>
  app.npm === undefined ? { url: app.url, headers: {} } : { command: `npx -y ${app.npm}@latest`, env: {} }

/** Its server on a computer, whoever added it and under whatever name. */
export const serverOf = (app: StoreApp, place: Place): McpServerInfo | undefined =>
  place.view.servers.find(({ target }) =>
    app.npm === undefined
      ? target.replace(/\/$/, "") === app.url
      : target.split(/\s+/).some((word) => word.replace(/(?<=.)@[^/@]*$/, "") === app.npm),
  )

/** How that is, in a word or two. */
export function stateOf({ status, switchedOff }: McpServerInfo) {
  if (switchedOff) return "Switched off"
  if (status === "failed") return "Not working"
  // The first time it may have to be downloaded.
  return status === "connecting" ? "Starting" : "Installed"
}

/** Those with all the words the person looks for. */
export function foundApps(find: string): StoreApp[] {
  const words = find.toLowerCase().split(/\s+/)
  return apps.filter(({ name, by, what }) => {
    const text = `${name} ${by} ${what}`.toLowerCase()
    return words.every((word) => text.includes(word))
  })
}
