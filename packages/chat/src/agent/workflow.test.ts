import type { Workflow, WorkflowAgent } from "@veynode/protocol"
import { expect, test } from "bun:test"

import { standingOf } from "./workflow"

const agent = (id: number, state: WorkflowAgent["state"], phase?: number): WorkflowAgent => ({
  id,
  label: `${id}`,
  state,
  phase,
})
const begun: Workflow = {
  toolCallId: "call",
  title: "Review",
  status: "running",
  startedAt: 1000,
  tokens: 0,
  phases: [
    { id: 1, title: "Read" },
    { id: 2, title: "Check" },
  ],
  agents: [agent(1, "waiting", 1)],
}
const now: Workflow = { ...begun, agents: [agent(1, "done", 1), agent(2, "failed", 1), agent(3, "running", 2)] }
const states = ({ phases }: ReturnType<typeof standingOf>) => phases.map(({ state }) => state)

test("a workflow that runs is as its task says, one that is over as the log says", () => {
  const runs = standingOf(begun, now, true)
  expect(states(runs)).toEqual(["failed", "running"])
  expect(runs).toMatchObject({ status: "running", failed: 1, line: ["1 of 3 agents"], since: 1000 })
  const ended: Workflow = {
    ...now,
    status: "completed",
    endedAt: 66_000,
    tokens: 412_345,
    agents: [agent(1, "done", 1), agent(2, "failed", 1), agent(3, "done", 2)],
  }
  // Its task may still be there for a moment.
  const over = standingOf(ended, now, true)
  expect(states(over)).toEqual(["failed", "done"])
  expect(over).toMatchObject({ line: ["3 agents", "1 failed", "412K tokens", "1m 05s"], since: undefined })
})

test("one that ran when the node ended does not any more, and nobody knows of one on a computer that is away", () => {
  expect(standingOf(begun, undefined, true)).toMatchObject({ status: "stopped", line: ["Stopped", "0 of 1 agent"] })
  expect(standingOf(begun, undefined, false)).toMatchObject({ status: "unknown", line: ["0 of 1 agent"] })
  const stopped = standingOf({ ...now, status: "stopped", endedAt: 3000 }, undefined, true)
  expect(states(stopped)).toEqual(["failed", "waiting"])
  expect(stopped.phases[1]?.agents[0]?.state).toBe("waiting")
})

test("agents of no phase have a row of their own, and many are one piece for each state", () => {
  const many = Array.from({ length: 20 }, (_, i) => agent(i, i < 5 ? "done" : "running", 1))
  const { phases } = standingOf(begun, { ...now, agents: [agent(50, "done"), ...many] }, true)
  expect(phases.map(({ title }) => title)).toEqual(["Agents", "Read", "Check"])
  expect(phases[1]?.pieces).toEqual([
    { state: "done", size: 5 },
    { state: "running", size: 15 },
  ])
})
