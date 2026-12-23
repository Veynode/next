import { expect, test } from "bun:test"
import type { Session } from "@veynode/protocol"

import { columnsOf, NOBODY, standsOf } from "./stands"

const chat = (id: string, status: Session["status"], updatedAt: number, more: Partial<Session> = {}): Session => ({
  ...{ id, agent: "claude", cwd: "/w", title: id, status, createdAt: 0, updatedAt },
  ...more,
})
const ids = (sessions: Session[], stands: ReturnType<typeof standsOf>) =>
  columnsOf(sessions, stands).map((column) => column.map(({ id }) => id).join(" "))

test("chats keep their places whatever they do, and one that comes later goes to the end", () => {
  const before = [
    chat("asks-late", "waiting", 9, { asking: { requestId: "r", at: 8, text: "?" } }),
    chat("asks-early", "waiting", 9, { asking: { requestId: "r", at: 2, text: "?" } }),
    chat("works", "running", 5),
    chat("done-early", "idle", 1),
    chat("done-late", "idle", 4),
    { id: "terminal", cwd: "/w", title: "terminal", status: "idle" as const, createdAt: 0, updatedAt: 6 },
    chat("not-begun", "idle", 6, { title: "" }),
  ]
  const stands = standsOf(before, NOBODY)
  expect(ids(before, stands)).toEqual(["asks-early asks-late", "works", "done-late done-early"])

  const status = { "asks-early": "running", works: "idle", "done-early": "waiting" } as Record<
    string,
    Session["status"]
  >
  const after = before.map((one) => ({ ...one, status: status[one.id] ?? one.status, updatedAt: 20 }))
  expect(standsOf(after, stands)).toBe(stands)
  const more = [chat("new", "running", 21), ...after]
  expect(ids(more, standsOf(more, stands))).toEqual(["asks-early asks-late", "works new", "done-late done-early"])
})

test("no more chats that are done come in than there is room for, also after one of them went to work", () => {
  const all = Array.from({ length: 10 }, (_, i) => chat(`c${i}`, "idle", 100 - i))
  const stands = standsOf(all, NOBODY)
  expect(ids(all, stands)[2]).toBe("c0 c1 c2 c3 c4 c5 c6 c7")
  expect(standsOf([{ ...all[0]!, status: "running" }, ...all.slice(1)], stands)).toBe(stands)
  // The next one takes the room of one that was deleted.
  const fewer = all.slice(1)
  expect(ids(fewer, standsOf(fewer, stands))[2]).toBe("c1 c2 c3 c4 c5 c6 c7 c8")
})
