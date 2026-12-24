import type { BackgroundTask, Workflow, WorkflowAgent } from "@veynode/protocol"
import { createContext, use } from "react"

import { spent } from "../parts/Elapsed"
import type { WorkflowItem } from "./timeline"

/** What the agent does in the background now, and how one of that is stopped. Null: nobody knows, as its computer is away. */
export type Tasks = { all: BackgroundTask[]; onStop: ((taskId: string) => Promise<void>) | undefined }
export const TasksContext = createContext<Tasks | null>(null)

type State = WorkflowAgent["state"]
export type Phase = {
  id: number
  title: string
  state: State
  agents: WorkflowAgent[]
  done: number
  /** The pieces of its strip: one for each agent, or one for each state when they are many. */
  pieces: { state: State; size: number }[]
}
/** `unknown`: it ran when this was read. */
export type Standing = {
  status: Workflow["status"] | "unknown"
  phases: Phase[]
  failed: number
  /** The quiet line, but for how long a workflow that runs does already. */
  line: string[]
  /** It runs since then. */
  since: number | undefined
}

/** More agents than this are no pieces any more that one can see. */
const MOST_PIECES = 12
const STATES: State[] = ["done", "failed", "running", "waiting"]
const amount = new Intl.NumberFormat("en-US", { notation: "compact", maximumSignificantDigits: 3 })

const count = (agents: WorkflowAgent[], state: State) => agents.filter((agent) => agent.state === state).length

/** The rows of the card. They are there from the beginning, so it is as high at its end. */
export function rowsOfWorkflow({ phases, agents }: Workflow): { id: number; title: string }[] {
  const known = new Set(phases.map(({ id }) => id))
  const isFree = agents.some(({ phase }) => phase === undefined || !known.has(phase))
  return isFree || phases.length === 0 ? [{ id: -1, title: "Agents" }, ...phases] : phases
}

/** How the workflow of a card stands, and its task while it is one. */
export function useStanding({ id, workflow: logged }: WorkflowItem): Standing & { task: BackgroundTask | undefined } {
  const tasks = use(TasksContext)
  const task = tasks?.all.find(({ workflow }) => workflow?.toolCallId === id)
  return { ...standingOf(logged, task?.workflow, tasks !== null), task }
}

/** How a workflow stands. `now`: how it goes, while it is among the tasks. `isHere`: what these are is known. */
export function standingOf(logged: Workflow, now: Workflow | undefined, isHere: boolean): Standing {
  const workflow = logged.status === "running" ? (now ?? logged) : logged
  const { title: _, startedAt, endedAt, tokens, agents } = workflow
  const status = workflow.status !== "running" || now ? workflow.status : isHere ? "stopped" : "unknown"
  const runs = status === "running"
  const known = new Set(workflow.phases.map(({ id }) => id))
  const phases = rowsOfWorkflow(workflow).map(({ id, title }): Phase => {
    const own = agents.filter(({ phase }) => (phase !== undefined && known.has(phase) ? phase : -1) === id)
    const done = count(own, "done")
    const failed = count(own, "failed")
    const state =
      own.length === 0
        ? "waiting"
        : done + failed < own.length
          ? runs
            ? "running"
            : "waiting"
          : failed > 0
            ? "failed"
            : "done"
    // Nothing runs any more in one that is over.
    const shown = runs ? own : own.map((one) => (one.state === "running" ? { ...one, state: "waiting" as const } : one))
    const pieces =
      shown.length > MOST_PIECES
        ? STATES.map((state) => ({ state, size: count(shown, state) })).filter(({ size }) => size > 0)
        : shown.map(({ state }) => ({ state, size: 1 }))
    return { id, title, state, agents: shown, done, pieces }
  })
  const done = count(agents, "done")
  const failed = count(agents, "failed")
  const all = `${agents.length} ${agents.length === 1 ? "agent" : "agents"}`
  const isDone = status === "completed"
  return {
    status,
    phases,
    failed,
    line: [
      ...(status === "stopped" ? ["Stopped"] : status === "failed" ? ["Failed"] : []),
      isDone ? all : `${done} of ${all}`,
      ...(isDone && failed > 0 ? [`${failed} failed`] : []),
      ...(isDone && tokens > 0 ? [`${amount.format(tokens)} tokens`] : []),
      ...(endedAt === undefined ? [] : [spent(Math.round((endedAt - startedAt) / 1000))]),
    ],
    since: runs ? startedAt : undefined,
  }
}
