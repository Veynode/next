import { expect, test } from "bun:test"
import { type McpServerInfo, SERVERS_ELSEWHERE_SINCE } from "@veynode/protocol"

import type { NodeStore } from "../../data/node"
import { nothingYet } from "../../data/node-view"
import type { Place } from "../../data/nodes"
import { appsFrom, placesBeside } from "./offered-apps"

const server = (name: string, more: Partial<McpServerInfo> = {}): McpServerInfo => ({
  ...{ name, target: "", pairs: [], status: "ready", entries: [{ tool: "overview", title: "Overview" }] },
  ...more,
})
const place = (device: string | undefined, more: Partial<Place> = {}, protocol = SERVERS_ELSEWHERE_SINCE): Place => ({
  ...{ id: device, device, isControlled: false, isHere: false, name: "Mini", node: {} as NodeStore, reach: "there" },
  view: {
    ...nothingYet,
    status: "online",
    protocol,
    servers: [server("prices"), server("off", { switchedOff: true })],
  },
  ...more,
})

test("the Apps of another computer are only for a chat whose node can ask it for them", () => {
  const [chat, mini] = [place("chat"), place("mini")]
  expect(appsFrom(mini, chat)).toEqual([
    { kind: "entry", server: "prices", of: "mini", tool: "overview", title: "Overview" },
  ])
  expect(appsFrom(mini, place("chat", { isControlled: true }))).toEqual([])
  expect(appsFrom(place("old", {}, SERVERS_ELSEWHERE_SINCE - 1), chat)).toEqual([])
  expect(appsFrom(place(undefined), chat)).toEqual([])

  const away = place("away", { view: { ...nothingYet, status: "offline", reach: "off" } })
  expect(placesBeside(chat, [chat, mini, away])).toEqual([mini])
  expect(placesBeside(place("old", {}, SERVERS_ELSEWHERE_SINCE - 1), [mini])).toEqual([])
})
