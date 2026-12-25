import type { Repeat, ScheduledTask } from "@veynode/protocol"
import { atom } from "jotai"

export const EVERY = {
  once: "Once",
  hourly: "Every hour",
  daily: "Every day",
  weekdays: "Weekdays",
  weekly: "Every week",
} as const

/** A task while it is written. */
export type Draft = {
  /** Of a new one it comes from its words. */
  name: string
  text: string
  every: keyof typeof EVERY
  day: 1 | 2 | 3 | 4 | 5 | 6 | 7
  /** The date and the time as the clock here shows them, whatever zone they are of. */
  at: number
  /** The minute of every hour. */
  minute: number
  zone: string
  changes: ScheduledTask["changes"]
  agent: string | undefined
  /** Null: none. Undefined: the person did not say. */
  cwd: string | null | undefined
  /** The computer, by its `placeKey`. */
  on: string | undefined
}

export const EXAMPLES: { name: string; text: string; every: Draft["every"] }[] = [
  {
    name: "Morning brief",
    text: "Tell me what changed in this folder since yesterday: commits, open branches and what is unfinished. Keep it short.",
    every: "weekdays",
  },
  {
    name: "Yesterday's commits",
    text: "Read the commits of yesterday and look for mistakes. Say nothing if you find none.",
    every: "weekdays",
  },
  {
    name: "Sort new issues",
    text: "Read the new issues of this project. Say which are urgent, and which are the same as another.",
    every: "daily",
  },
]

/** What was written and not kept, by the task, or "" for a new one: it is there when the dialog is opened again. */
export const draftsAtom = atom<Record<string, Draft>>({})

const two = (value: number) => String(value).padStart(2, "0")

export function draftFrom(task: ScheduledTask | undefined, now: number): Draft {
  const at = new Date(now)
  at.setDate(at.getDate() + 1)
  at.setHours(9, 0, 0, 0)
  if (!task)
    return {
      ...{ name: "", text: "", every: "weekdays", day: 1, at: at.getTime(), minute: 0, changes: "ask" },
      zone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      ...{ agent: undefined, cwd: undefined, on: undefined },
    }
  const { when } = task
  if (when.kind !== "hourly") {
    const [hour = 0, minute = 0] = when.time.split(":").map(Number)
    if (when.kind === "once") at.setTime(new Date(`${when.date}T00:00`).getTime())
    at.setHours(hour, minute)
  }
  const days = when.kind === "daily" ? when.days : []
  return {
    ...{ name: task.name, text: task.text, zone: task.zone, changes: task.changes, agent: task.agent },
    ...{ cwd: task.cwd ?? null, on: undefined, at: at.getTime() },
    minute: when.kind === "hourly" ? when.minute : 0,
    day: days.length === 1 ? (days[0] as Draft["day"]) : 1,
    every: when.kind !== "daily" ? when.kind : days.length === 7 ? "daily" : days.length === 1 ? "weekly" : "weekdays",
  }
}

export function repeatFrom({ every, day, at, minute }: Draft): Repeat {
  const date = new Date(at)
  const time = `${two(date.getHours())}:${two(date.getMinutes())}`
  if (every === "hourly") return { kind: "hourly", minute }
  if (every === "once")
    return { kind: "once", date: `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`, time }
  const days = every === "daily" ? [1, 2, 3, 4, 5, 6, 7] : every === "weekdays" ? [1, 2, 3, 4, 5] : [day]
  return { kind: "daily", days, time }
}

const LONGEST = 40

/** The first words of a task, whole ones where there are spaces. */
export function nameFrom(text: string): string {
  const line = text.trim().split("\n")[0]!.trim()
  const sentence = /^.*?[.!?:。！？：](?=\s|$|\p{Lo})/u.exec(line)?.[0].slice(0, -1) || line
  const letters = [...sentence]
  if (letters.length <= LONGEST) return sentence
  const short = letters.slice(0, LONGEST).join("")
  return `${short.replace(/\s+\S*$/, "") || short}…`
}
