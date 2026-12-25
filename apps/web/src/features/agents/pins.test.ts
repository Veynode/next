import type { Session } from "@veynode/protocol"
import { expect, test } from "bun:test"

import { underIn } from "./folders"
import { cameAt, PINNED, pinnedOf } from "./pins"

const chat = (id: string, more: Partial<Session> = {}): Session => ({
  ...{ id, agent: "claude", cwd: "/work", title: id, status: "idle", createdAt: 1, updatedAt: 1 },
  ...more,
})
const pinned = (...chats: Session[]) => [...pinnedOf(chats, underIn(new Map(chats.map((one) => [one.id, one]))))]

test("a pinned chat takes those that it began along, and one of these is pinned without it", () => {
  const began = [chat("a1", { startedBy: "a" }), chat("a2", { startedBy: "a1" })]
  expect(pinned(chat("a", { pinnedAt: 5 }), ...began, chat("b"))).toEqual(["a", "a1", "a2"])
  expect(pinned(chat("a"), chat("a1", { startedBy: "a", pinnedAt: 5 }), chat("b"))).toEqual(["a1"])
})

test("a pinned chat stays where it is when it is done with something", () => {
  const one = chat("a", { pinnedAt: 5, endedAt: 90 })
  expect([cameAt(PINNED, one), cameAt("/work", one)]).toEqual([5, 90])
})
