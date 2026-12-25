import { expect, test } from "bun:test"
import type { StoreApp } from "@veynode/protocol"

import type { Place } from "../../data/nodes"
import { foundApps, serverOf } from "./apps"

const app = (id: string, name: string, by: string) => ({ id, name, by, what: "", website: "", hasPicture: false })
const apps: StoreApp[] = [
  { ...app("ios", "iOS Simulator", "Veynode"), npm: "@veynode/ios-simulator-mcp-app", args: [] },
  { ...app("android", "Android Simulator", "Veynode"), npm: "@veynode/android-simulator-mcp-app", args: [] },
  { ...app("drawio", "draw.io", "draw.io"), url: "https://mcp.draw.io/mcp" },
  { ...app("vercel", "Vercel", "Vercel"), url: "https://mcp.vercel.com/" },
]

const idIn = (target: string) => {
  const place = { view: { servers: [{ name: "mine", target, status: "off" }] } } as unknown as Place
  return apps.find((app) => serverOf(app, place))?.id
}

test("an App is known by its package or address, however it was added", () => {
  expect(idIn("npx -y @veynode/ios-simulator-mcp-app@latest --stdio")).toBe("ios")
  expect(idIn("bunx @veynode/android-simulator-mcp-app")).toBe("android")
  expect(idIn("https://mcp.draw.io/mcp/")).toBe("drawio")
  expect(idIn("https://mcp.vercel.com")).toBe("vercel")
  expect(idIn("npx -y @veynode/ios-simulator-mcp-app-other")).toBeUndefined()
})

const computer = (system?: string, target?: string) =>
  ({ view: { system, servers: target ? [{ name: "mine", target, status: "off" }] : [] } }) as unknown as Place

test("Apps are found by all the words, in any order", () => {
  expect(foundApps(apps, "simulator veynode IOS", [computer("mac")]).map(({ id }) => id)).toEqual(["ios"])
  expect(foundApps(apps, " ", [computer("mac")])).toEqual(apps)
})

test("an App that no computer there can run is not offered, unless one has it", () => {
  const ios = [{ ...apps[0]!, systems: ["mac" as const] }]
  expect(foundApps(ios, "", [computer("windows"), computer("linux")])).toEqual([])
  expect(foundApps(ios, "", [computer("windows"), computer("mac")])).toEqual(ios)
  // One before 0.2.0-beta.22 does not say what it runs.
  expect(foundApps(ios, "", [computer()])).toEqual(ios)
  expect(foundApps(ios, "", [computer("linux", "npx -y @veynode/ios-simulator-mcp-app@latest")])).toEqual(ios)
})
