import type { BenchTab } from "@veynode/protocol"
import { afterEach, expect, spyOn, test } from "bun:test"

import { nodes } from "../../data/node"
import type { Place } from "../../data/nodes"
import { canTake, globalOf, sendTab } from "./send-tab"

type Asked = [computer: string, what: string, ...rest: unknown[]]

/** Two computers, each with a Global and a chat: `mac-global`, `mac-chat`. */
function computers({ fails = false } = {}) {
  const asked: Asked[] = []
  const place = (name: string) =>
    ({
      name,
      node: {
        has: (id: string) => id.startsWith(`${name}-`),
        sendTab: async (...params: unknown[]) => (asked.push([name, "send", ...params]), "sent"),
        closeTabs: async (...params: unknown[]) => void asked.push([name, "close", ...params]),
        request: async (_: string, params: unknown) => {
          if (fails) throw new Error("Not connected")
          asked.push([name, "open", params])
          return "opened"
        },
      },
      view: { status: "online", global: { session: { id: `${name}-global` } } },
    }) as unknown as Place
  const places = [place("mac"), place("ubuntu")]
  const spy = spyOn(nodes, "of").mockImplementation((id) => places.find(({ node }) => node.has(id)) ?? places[0]!)
  restore = () => spy.mockRestore()
  return asked
}
let restore = () => {}
afterEach(() => restore())

const desktop: BenchTab = { id: "desktop", kind: "desktop" }
const screen: BenchTab = { id: "screen-ubuntu-global", kind: "screen", of: "ubuntu-global", name: "ubuntu" }
const terminal: BenchTab = { id: "t", kind: "terminal", title: "Terminal", ended: false }

test("a screen goes to a chat of another computer, and from there only back to its own", async () => {
  const asked = computers()
  await sendTab("ubuntu-global", desktop, "mac-chat")
  expect(asked.splice(0)).toEqual([
    ["mac", "open", { sessionId: "mac-chat", kind: "screen", of: "ubuntu-global", name: "ubuntu" }],
    ["ubuntu", "close", "ubuntu-global", ["desktop"]],
  ])
  expect(canTake("mac-chat", screen, "mac-global")).toBe(false)
  expect(globalOf("mac-chat", screen)).toBe("ubuntu-global")
  await sendTab("mac-chat", screen, "ubuntu-global")
  expect(asked).toEqual([
    ["ubuntu", "open", { sessionId: "ubuntu-global", kind: "desktop" }],
    ["mac", "close", "mac-chat", [screen.id]],
  ])
})

test("what runs on a computer stays there", () => {
  computers()
  expect(canTake("ubuntu-global", terminal, "ubuntu-chat")).toBe(true)
  expect(canTake("ubuntu-global", terminal, "mac-chat")).toBe(false)
  // Nobody knows this chat, and the first computer is not asked instead.
  expect(canTake("mac-global", desktop, "gone")).toBe(false)
})

test("a screen that did not get there stays where it was", async () => {
  const asked = computers({ fails: true })
  await expect(sendTab("ubuntu-global", desktop, "mac-chat")).rejects.toThrow("Not connected")
  expect(asked).toEqual([])
})

test("an App of another computer does not go to the Tabs of the chat's one, where it would pass for one of that", () => {
  computers()
  const app = (server: string) => ({ id: "a", kind: "app", server }) as BenchTab
  expect(globalOf("mac-chat", app("prices"))).toBe("mac-global")
  expect(globalOf("mac-chat", app("ubuntu:prices"))).toBeUndefined()
  expect(canTake("mac-chat", app("ubuntu:prices"), "mac-global")).toBe(false)
})
