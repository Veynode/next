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

test("the chats of a computer that answers late come after those that are there", () => {
  const first = [chat("old", "idle", 1), chat("new", "idle", 5)]
  const stands = standsOf(first, NOBODY)
  const all = [...first, chat("late", "idle", 3), chat("latest", "idle", 9)]
  expect(ids(all, standsOf(all, stands))[2]).toBe("new old latest late")
})

test("a chat that failed stands behind the questions until they have opened it, then among the finished", () => {
  const all = [
    chat("asks", "waiting", 9, { asking: { requestId: "r", at: 8, text: "?" } }),
    chat("failed", "idle", 5, { failed: true, unseen: true }),
    chat("failed-late", "idle", 6, { failed: true, unseen: true }),
    chat("opened", "idle", 4, { failed: true }),
    chat("done", "idle", 3, { unseen: true }),
  ]
  const stands = standsOf(all, NOBODY)
  expect(ids(all, stands)).toEqual(["asks failed-late failed", "", "opened done"])
  const seen = all.map((one) => ({ ...one, unseen: undefined }))
  expect(standsOf(seen, stands)).toBe(stands)
  expect(ids(seen, standsOf(seen, NOBODY))).toEqual(["asks", "", "failed-late failed opened done"])
})
