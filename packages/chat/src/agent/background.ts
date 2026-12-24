import type { BackgroundTask, EndedTask, WorkflowAgent } from "@veynode/protocol"

import { spent } from "../parts/Elapsed"

/** One that runs in the background, or one that is over. */
export type Task = BackgroundTask & Partial<EndedTask>

/** All of them by when they began, so that each keeps its place when it ends. */
export const tasksOf = (running: BackgroundTask[], ended: EndedTask[] = []): Task[] =>
  [...ended, ...running].toSorted(
    (a, b) => (a.startedAt ?? 0) - (b.startedAt ?? 0) || (a.startedAt === undefined ? 0 : a.id < b.id ? -1 : 1),
  )

const KINDS = { command: "Command", agent: "Agent", other: "Task" }
const STATES = { completed: "done", failed: "failed", stopped: "waiting" } as const

export type SaidOfTask = {
  title: string
  state: WorkflowAgent["state"]
  /** The quiet line, but for how long one that runs does already. */
  line: string[]
  /** It runs since then. */
  since: number | undefined
}

export function saidOf({ title, kind, workflow, startedAt, endedAt, how }: Task): SaidOfTask {
  const about = { title: workflow?.title ?? title, state: how ? STATES[how] : ("running" as const) }
  const name = workflow ? "Workflow" : KINDS[kind]
  const took = startedAt !== undefined && endedAt !== undefined && spent(Math.round((endedAt - startedAt) / 1000))
  if (how === "failed" || how === "stopped") {
    const word = how === "failed" ? "Failed" : "Stopped"
    return { ...about, line: [name, took ? `${word} after ${took}` : word], since: undefined }
  }
  const agents = workflow?.agents ?? []
  const count = (state: WorkflowAgent["state"]) => agents.filter((agent) => agent.state === state).length
  const all = `${agents.length} ${agents.length === 1 ? "agent" : "agents"}`
  const failed = count("failed")
  const counted =
    agents.length === 0
      ? [name]
      : how
        ? [all, ...(failed > 0 ? [`${failed} failed`] : [])]
        : [`${count("done")} of ${all}`]
  return { ...about, line: [...counted, ...(took ? [took] : [])], since: how ? undefined : startedAt }
}

export const countOf = (tasks: Task[]) => ({
  running: tasks.filter(({ how }) => how === undefined).length,
  failed: tasks.filter(({ how }) => how === "failed").length,
})

/** What the chat says of them in a few words, fewer after what the agent is at. */
export const wordsOf = (running: number, failed: number, isBrief: boolean): string =>
  running > 0
    ? `${running} ${isBrief ? "" : "running "}in background`
    : failed > 0
      ? `${failed} failed in background`
      : "Done"
