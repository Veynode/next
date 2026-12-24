import { type ScheduledRun, type ScheduledTask, type Session } from "@veynode/protocol"

import { isGone, type Place } from "../data/nodes"

/** A task on the computer that does it. */
export type Scheduled = {
  place: Place
  task: ScheduledTask
  run: ScheduledRun | undefined
  session: Session | undefined
}

/** Whether one of the computers can do something at set times. */
export const hasScheduled = (places: Place[]) => places.some(({ view }) => view.scheduled !== undefined)

/** The tasks of all computers, the next first. `run`: the last that began, with its chat. */
export const scheduledOn = (places: Place[]): Scheduled[] =>
  places
    .flatMap((place) =>
      (place.view.scheduled ?? []).map((task) => {
        const run = task.runs.find(({ state }) => state !== "skipped")
        const isIt = ({ id }: Session) => id === run?.sessionId
        const session = place.view.sides.find(isIt) ?? place.view.sessions.find(isIt)
        return { place, task, run, session }
      }),
    )
    .toSorted((a, b) => (a.task.next ?? Infinity) - (b.task.next ?? Infinity) || a.task.createdAt - b.task.createdAt)

/** Whether it waits for the person. Of a computer that is gone nobody knows, and no answer would reach it. */
export const isAsking = ({ place, run, session }: Scheduled): boolean =>
  !isGone(place) && run?.state === "running" && (session?.status === "waiting" || session?.takeover !== undefined)

/** What is to be said of one before it is opened. */
export function lookOf(one: Scheduled): "asks" | "failed" | "new" | undefined {
  if (isAsking(one)) return "asks"
  if (!one.run || one.run.seen || one.run.state === "running") return undefined
  return one.run.state === "failed" ? "failed" : "new"
}

/** Of all of them the one thing that matters most. */
export function markOf(all: Scheduled[]) {
  const looks = all.map(lookOf)
  return (["asks", "failed", "new"] as const).find((look) => looks.includes(look))
}
