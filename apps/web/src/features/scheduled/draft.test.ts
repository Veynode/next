import { expect, test } from "bun:test"
import type { Repeat, ScheduledTask } from "@veynode/protocol"

import { draftFrom, nameFrom, repeatFrom } from "./draft"

const NOW = new Date(2026, 11, 25, 15).getTime()

test("how often a task runs is the same after its dialog, when nothing was changed there", () => {
  const all: Repeat[] = [
    { kind: "once", date: "2026-12-31", time: "23:55" },
    { kind: "hourly", minute: 15 },
    { kind: "daily", days: [1, 2, 3, 4, 5, 6, 7], time: "00:00" },
    { kind: "daily", days: [1, 2, 3, 4, 5], time: "08:30" },
    { kind: "daily", days: [7], time: "09:00" },
  ]
  for (const when of all) {
    const task = { name: "a", text: "b", when, zone: "UTC", agent: "claude", changes: "ask" } as ScheduledTask
    expect(repeatFrom(draftFrom(task, NOW))).toEqual(when)
  }
})

test("a task is called by its first words", () => {
  expect(nameFrom("Run the tests. If something fails, find out why")).toBe("Run the tests")
  expect(nameFrom("看看昨天的提交。有错就告诉我")).toBe("看看昨天的提交")
  expect(nameFrom("Look at all the pull requests of the last week and sort them")).toBe(
    "Look at all the pull requests of the…",
  )
})
