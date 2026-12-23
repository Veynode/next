import { expect, test } from "bun:test"
import type { BenchTab } from "@veynode/protocol"

import { AppStore } from "./apps"

// All that an App which has not started has to do with a page.
Object.assign(globalThis, { window: globalThis.window ?? new EventTarget() })

const app = (id: string) => ({ id, title: id, server: "s", input: {}, result: { content: [] } })
const tab = (appId: string): BenchTab => ({ id: `app-${appId}`, kind: "app", appId, title: appId, server: "s" })

test("an App lives while it has a tab, or is the one in the conversation", () => {
  const store = new AppStore(async () => null as never)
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
