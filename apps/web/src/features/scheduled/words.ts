import { type Repeat, repeatText, type ScheduledTask } from "@veynode/protocol"
import { clockOf, dateOf, weekdayOf, whenOf } from "@veynode/ui"

import type { Place } from "../../data/nodes"
import { folderName } from "../agents/folder-name"

/** A time of a task, "09:00", as this device writes it. */
const written = (time: string) => clockOf(Date.parse(`2026-01-15T${time}`))

function dayOf(date: string): string {
  const noon = Date.parse(`${date}T12:00`)
  return `${weekdayOf(noon)}, ${dateOf(noon)}`
}

/** Weekdays at 09:00. */
export const repeatOf = (when: Repeat): string =>
  when.kind === "once" ? `${dayOf(when.date)} at ${written(when.time)}` : repeatText(when, written)

/** Its folder, and its computer if that is another one. */
export const whereOf = (place: Place, { cwd }: Pick<ScheduledTask, "cwd">): string =>
  [cwd === undefined ? "" : folderName(cwd), place.id === undefined ? "" : place.name].filter(Boolean).join(" · ")

const DAY = 24 * 60 * 60_000

/** The time alone when that is today, the day of the week within a week, or else the date. */
export function shortWhen(at: number, now = Date.now()): string {
  const isToday = new Date(at).toDateString() === new Date(now).toDateString()
  return !isToday && Math.abs(at - now) < 6 * DAY ? `${weekdayOf(at)} ${clockOf(at)}` : whenOf(at)
}

export const CHANGES = { ask: "Ask me first", never: "Never", allowed: "Allowed" } as const
