import { expect, test } from "bun:test"

import type { Place } from "../../data/nodes"
import { apps, foundApps, serverOf } from "./apps"

const idIn = (target: string) => {
  const place = { view: { servers: [{ name: "mine", target, status: "off" }] } } as unknown as Place
  return apps.find((app) => serverOf(app, place))?.id
}

test("an App is known by its package or address, however it was added", () => {
  expect(idIn("npx -y @veynode/ios-simulator-mcp-app@latest")).toBe("ios-simulator")
  expect(idIn("bunx @veynode/android-simulator-mcp-app")).toBe("android-simulator")
  expect(idIn("https://mcp.draw.io/mcp/")).toBe("drawio")
  expect(idIn("npx -y @veynode/ios-simulator-mcp-app-other")).toBeUndefined()
})

test("Apps are found by all the words, in any order", () => {
  expect(foundApps("simulator veynode IOS").map(({ id }) => id)).toEqual(["ios-simulator"])
  expect(foundApps(" ")).toEqual(apps)
})
