import { expect, test } from "bun:test"
import type { BenchTab } from "@veynode/protocol"

import type { AppStorage } from "./app-storage"
import { AppStore } from "./apps"

// All that an App which has not started has to do with a page.
Object.assign(globalThis, { window: globalThis.window ?? new EventTarget() })

const app = (id: string) => ({ id, title: id, server: "s", input: {}, result: { content: [] } })
const tab = (appId: string): BenchTab => ({ id: `app-${appId}`, kind: "app", appId, title: appId, server: "s" })

function moving() {
  const store = new AppStore(
    async () => null as never,
    () => true,
  )
  /** As the node tells of a session's tabs. */
  const hear = (sessionId: string, tabs: BenchTab[]) => {
    store.adopt(sessionId, tabs)
    store.keep(sessionId, tabs)
  }
  return { store, hear }
}

test("an App lives while it has a tab, or is the one in the conversation", () => {
  const store = new AppStore(
    async () => null as never,
    () => true,
  )
  const a = store.host("s", app("a"))
  store.setInTalk("s", "a")
  store.keep("s", [])
  expect(store.host("s", app("a"))).toBe(a)

  // Beside the chat it is the same one, and so it is when its tab is closed.
  store.keep("s", [tab("a")])
  store.keep("s", [])
  expect(store.host("s", app("a"))).toBe(a)

  // Another one is the last now. That one has no say in what is beside the chat.
  store.keep("s", [tab("a")])
  store.setInTalk("s", "b")
  expect(store.host("s", app("a"))).toBe(a)
  store.keep("s", [])
  expect(store.host("s", app("a"))).not.toBe(a)
})

test("an App goes on when its tab goes to another session, and ends with it there", () => {
  const { store, hear } = moving()
  store.keep("s", [tab("a")])
  store.keep("side", [])
  const a = store.host("s", app("a"))
  const git = store.host("s", { ...app("git"), server: "Veynode" }, true)

  const own: BenchTab = { id: "git", kind: "own", app: "git" }
  hear("side", [tab("a"), own])
  expect(store.host("side", app("a"))).toBe(a)
  // Each session has its own of these.
  expect(store.host("s", { ...app("git"), server: "Veynode" }, true)).toBe(git)
  // What the session before still says is no news: it was said before the tab left.
  hear("s", [tab("a"), own])
  hear("s", [own])
  expect(store.host("side", app("a"))).toBe(a)

  hear("side", [])
  expect(store.running("side", "a")).toBeUndefined()
})

test("the App that goes to another session is the one in the tab, not one that runs in a conversation", () => {
  const { store, hear } = moving()
  store.setInTalk("s", "a")
  const inTalk = store.host("s", app("a"))
  hear("side", [tab("a")])
  const inTab = store.host("side", app("a"))

  hear("t", [tab("a")])
  hear("side", [])
  expect(store.host("t", app("a"))).toBe(inTab)
  expect(store.host("s", app("a"))).toBe(inTalk)

  // Back where it began, it takes the place of that one.
  hear("s", [tab("a")])
  hear("t", [])
  expect(store.host("s", app("a"))).toBe(inTab)
})

test("what an App keeps and may hear is not that of a server with its name on another computer", async () => {
  const opened: string[] = []
  const storage = { open: async (box: string) => void opened.push(box), of: () => ({}), change: () => {} }
  const store = new AppStore(
    async () => ({ url: "about:blank", html: "" }) as never,
    () => true,
    async () => storage as unknown as AppStorage,
  )
  const listens: unknown[] = []
  store.mayListen = (whose) => void listens.push([whose.server, whose.of])
  for (const of of [undefined, "mini"]) {
    const { source } = store.host("s", { ...app(`a ${of}`), ...(of && { of }) }) as unknown as {
      source: { onOpen: () => Promise<unknown>; mayListen: () => unknown }
    }
    await source.onOpen()
    source.mayListen()
  }
  expect(opened).toEqual(["s", "mini:s"])
  expect(listens).toEqual([
    ["s", undefined],
    ["s", "mini"],
  ])
})
