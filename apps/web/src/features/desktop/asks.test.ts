import { expect, test } from "bun:test"
import type { Session } from "@veynode/protocol"

import { asksOnScreen } from "./asks"

const session = (id: string, more: Partial<Session> = {}): Session => ({
  ...{ id, agent: "claude", cwd: "/work", title: id, status: "waiting", createdAt: 0, updatedAt: 0 },
  ...more,
})
const onScreen = { takeover: { requestId: "r", task: "Allow it", reason: "", until: "" } }

test("the screen shows what the chat asks for that it was opened from, also one that is in no list", () => {
  const inTab = session("tab", { takeover: { ...onScreen.takeover, terminal: { tabId: "t", title: "zsh" } } })
  const view = {
    sessions: [session("idle"), inTab, session("chat", onScreen)],
    sides: [
      session("run", { ...onScreen, run: { task: "t" } }),
      session("side", { ...onScreen, parentSessionId: "idle" }),
    ],
  }
  expect(["chat", "run", "idle", "tab"].map((chat) => asksOnScreen(view, chat)?.id)).toEqual([
    "chat",
    "run",
    "side",
    "chat",
  ])
  expect(asksOnScreen({ ...view, sessions: [] })?.id).toBe("run")
})
