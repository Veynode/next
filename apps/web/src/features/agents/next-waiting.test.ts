import type { Session } from "@veynode/protocol"
import { expect, test } from "bun:test"

import { nextWaiting } from "./next-waiting"

const chat = (id: string, status: Session["status"], updatedAt: number) => ({ id, status, updatedAt }) as Session

test("goes round the chats that wait, from the one that has waited longest", () => {
  const all = [chat("b", "waiting", 2), chat("x", "running", 0), chat("c", "waiting", 3), chat("a", "waiting", 1)]
  expect([undefined, "x", "a", "b", "c"].map((open) => nextWaiting(all, open))).toEqual(["a", "a", "b", "c", "a"])
})

test("leads nowhere when no other one waits", () => {
  expect(nextWaiting([chat("a", "waiting", 1), chat("x", "idle", 2)], "a")).toBeUndefined()
  expect(nextWaiting([chat("x", "idle", 2)], "x")).toBeUndefined()
})
