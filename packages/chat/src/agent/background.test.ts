import type { EndedTask, Workflow } from "@veynode/protocol"
import { expect, test } from "bun:test"

import { countOf, saidOf, type Task, tasksOf, wordsOf } from "./background"

const task = (id: string, startedAt: number) => ({ id, title: id, kind: "command" as const, canStop: true, startedAt })
const ended = (id: string, startedAt: number, how: EndedTask["how"]) => ({
  ...task(id, startedAt),
  endedAt: startedAt + 128_000,
  how,
})

test("a task keeps its place when it ends", () => {
  const all = [task("a", 1), task("c", 2), task("b", 2), task("d", 3)]
  const order = (tasks: { id: string }[]) => tasks.map(({ id }) => id)
  const before = order(tasksOf(all))
  expect(before).toEqual(["a", "b", "c", "d"])
  expect(order(tasksOf([all[0]!, all[3]!], [ended("c", 2, "completed"), ended("b", 2, "failed")]))).toEqual(before)
  // Older nodes do not say when they began.
  expect(order(tasksOf(["z", "y"].map((id) => ({ ...task(id, 0), startedAt: undefined }))))).toEqual(["z", "y"])
})

test("what the chat says of them all", () => {
  const some = [task("a", 1), ended("b", 2, "failed"), ended("c", 3, "completed")]
  const words = (tasks: Task[], isBrief = false) => {
    const { running, failed } = countOf(tasks)
    return wordsOf(running, failed, isBrief)
  }
  expect(words(some)).toBe("1 running in background")
  expect(words(some, true)).toBe("1 in background")
  expect(words(some.slice(1))).toBe("1 failed in background")
  expect(words(some.slice(2))).toBe("Done")
})

test("what is said of one, as it runs and when it is over", () => {
  const agents = [
    { id: 1, label: "", state: "done" as const },
    { id: 2, label: "", state: "failed" as const },
  ]
  const workflow: Workflow = {
    toolCallId: "",
    title: "Review",
    status: "running",
    startedAt: 1,
    tokens: 0,
    phases: [],
    agents,
  }
  expect(saidOf(task("a", 1))).toEqual({ title: "a", state: "running", line: ["Command"], since: 1 })
  expect(saidOf({ ...task("a", 1), workflow })).toMatchObject({ title: "Review", line: ["1 of 2 agents"] })
  expect(saidOf({ ...ended("a", 1, "completed"), workflow }).line).toEqual(["2 agents", "1 failed", "2m 08s"])
  expect(saidOf(ended("a", 1, "failed"))).toMatchObject({ state: "failed", line: ["Command", "Failed after 2m 08s"] })
  expect(saidOf(ended("a", 1, "stopped"))).toMatchObject({ state: "waiting", since: undefined })
})
