import { type Repeat, repeatText, type ScheduledTask } from "@veynode/protocol"

import type { Place } from "../../data/nodes"
import { folderName } from "../agents/folder-name"

const clockOf = (day: Date) => day.toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit", hourCycle: "h23" })

const dateOf = (date: string) =>
  new Date(`${date}T12:00`).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" })

/** Weekdays at 09:00. */
export const repeatOf = (when: Repeat): string =>
  when.kind === "once" ? `${dateOf(when.date)} at ${when.time}` : repeatText(when)

/** Its folder, and its computer if that is another one. */
export const whereOf = (place: Place, { cwd }: Pick<ScheduledTask, "cwd">): string =>
  [cwd === undefined ? "" : folderName(cwd), place.id === undefined ? "" : place.name].filter(Boolean).join(" · ")

const DAY = 24 * 60 * 60_000

/** The time alone when that is today, the day of the week within a week, or else the date. */
export function shortWhen(at: number, now = Date.now()): string {
  const [day, today] = [new Date(at), new Date(now)]
  if (day.toDateString() === today.toDateString()) return clockOf(day)
  if (Math.abs(at - now) < 6 * DAY) return `${day.toLocaleDateString("en-US", { weekday: "short" })} ${clockOf(day)}`
  return day.toLocaleDateString("en-US", { month: "short", day: "numeric" })
}

export const CHANGES = { ask: "Ask me first", never: "Never", allowed: "Allowed" } as const
