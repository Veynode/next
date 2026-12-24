import { runs, type Step, textOf } from "./steps"
import { type ImageItem, type Timeline, type TimelineItem, waits } from "./timeline"

/** A prompt this long after the one before has its time above it. */
const PAUSE = 60 * 60 * 1000

/** The air above a row. A paragraph after a paragraph has more, a prompt right after a prompt less. */
const GAP = 12
const PARAGRAPH = 20
const RUN = 4

/** One line of the list. The list draws a row again only when a field of it is another one. */
export type Row = {
  id: string
  item: TimelineItem
  /** Of several steps in a row, which are one line: all of them. `item` is the first. */
  steps: Step[] | undefined
  /** Of several pictures of the agent in a row, which stand side by side: all of them. `item` is the first. */
  pictures?: ImageItem[] | undefined
  /** What a subagent did, under the call that started it. */
  nested: TimelineItem[]
  time: string | undefined
  /** It is the last one and the turn goes on: it may grow. */
  live: boolean
  /** The turn it is in goes on. */
  running: boolean
  /** So does this line of steps, though none of them runs: when the last thing came. */
  still?: number | undefined
  /** The space before it, in px. */
  above: number
  /** The sides on which its bubble meets another one: "above", "below" or both. */
  joins: string | undefined
  /** It is news to a reader who is further up, or so many are. */
  news: boolean | number
  /** The turn failed with this, and nothing came after it. */
  fails?: boolean | undefined
  /** Of one with pictures: how sharp the screen is that they are drawn for (see use-density.ts). */
  density?: number | undefined
  /** Its App runs here, and is so high. */
  appHeight?: number | undefined
}

/** What is said or asked, not each step of the work. */
const isNews = (item: TimelineItem) =>
  item.kind === "text" ||
  item.kind === "image" ||
  item.kind === "question" ||
  item.kind === "takeover" ||
  item.kind === "secret" ||
  item.kind === "notice" ||
  (item.kind === "tool" && item.ask !== undefined)

const NONE: TimelineItem[] = []

/** The last list of what is in a call, or beside a picture: the same one again while nothing in it changed. */
const lists = new WeakMap<TimelineItem, TimelineItem[]>()
function listOf<T extends TimelineItem>(call: TimelineItem, now: T[]): T[] {
  const last = lists.get(call)
  if (last?.length === now.length && last.every((item, i) => item === now[i])) return last as T[]
  lists.set(call, now)
  return now
}

/** A step of the work that is not for itself: no App or workflow, no plan to agree to, nothing that waits for the person. */
function stepIn({ item, nested }: Row): Step | undefined {
  if (item.kind === "thought") return { item, nested }
  if (item.kind !== "tool" || item.app || item.workflow || waits(item) || nested.some(waits)) return undefined
  return item.toolKind === "switch_mode" && textOf(item) !== "" ? undefined : { item, nested }
}

/** The last steps that began with an item: the same ones again while nothing in them changed. */
const lines = new WeakMap<TimelineItem, Step[]>()
function runOf(now: Step[]): Step[] {
  const first = now[0]!.item
  const last = lines.get(first)
  if (
    last?.length === now.length &&
    last.every((step, i) => step.item === now[i]!.item && step.nested === now[i]!.nested)
  )
    return last
  lines.set(first, now)
  return now
}

/** All that was done between two things that are said is one row. A single step stays as it is. */
function folded(rows: Row[]): Row[] {
  const all: Row[] = []
  let run: { row: Row; step: Step }[] = []
  const end = () => {
    const first = run[0]?.row
    if (first && run.length > 1 && run.some(({ step }) => step.item.kind === "tool"))
      all.push({
        ...first,
        steps: runOf(run.map(({ step }) => step)),
        nested: NONE,
        news: run.some(({ row }) => row.news !== false),
      })
    else all.push(...run.map(({ row }) => row))
    run = []
  }
  for (const row of rows) {
    const step = stepIn(row)
    if (step) run.push({ row, step })
    else {
      end()
      all.push(row)
    }
  }
  end()
  return all
}

/** The agent does nothing until it is answered. What the person does by hand, or is asked to give, is beside its work. */
const holdsUp = (item: TimelineItem) => item.kind !== "takeover" && item.kind !== "secret" && waits(item)

/** Whether an item shows by itself that work goes on. */
const busy = (item: TimelineItem | undefined) => (item?.kind === "tool" || item?.kind === "thought") && runs({ item })

/** The agent works, and nothing says so: nothing that it does runs, and it does not wait for an answer. */
export const isStill = ({ running, items, cut }: Timeline, end: Row | undefined): boolean =>
  running && !(end?.steps?.some(runs) ?? busy(end?.item)) && ![...items, ...(cut ?? [])].some(holdsUp)

/** The rows of a session: its own items, with those of its subagents under the calls that started them. */
export function rowsOf(timeline: Timeline): Row[] {
  const { items, running, earlier } = timeline
  const byId = new Map(items.map((item) => [item.id, item]))
  const asked = new Set(items.flatMap((item) => (item.kind === "question" && item.toolCallId ? [item.toolCallId] : [])))
  const nested = new Map<string, TimelineItem[]>()
  const rows: Row[] = []
  const timeOf = clock()
  let before = earlier?.promptAt ?? Number.NEGATIVE_INFINITY
  for (const item of items) {
    // The question is drawn in the place of the call that asks it.
    if (item.kind === "tool" && asked.has(item.id)) continue
    if (item.kind === "notice" && item.past) continue
    // However deep subagents go, their work is one list under the first.
    let root = item
    for (let up = item.parent; up !== undefined; up = root.parent) {
      const parent = byId.get(up)
      if (!parent) break
      root = parent
    }
    if (root !== item) {
      const list = nested.get(root.id)
      if (list) list.push(item)
      else nested.set(root.id, [item])
      continue
    }
    const last = rows.at(-1)
    if (item.kind === "image" && last?.item.kind === "image") {
      last.pictures = [...(last.pictures ?? [last.item]), item]
      last.news = last.pictures.length
      continue
    }
    const row: Row = {
      id: item.id,
      item,
      steps: undefined,
      nested: NONE,
      time: undefined,
      live: false,
      running: false,
      above: GAP,
      joins: undefined,
      news: isNews(item),
    }
    if (item.kind === "prompt") {
      if (item.at - before > PAUSE) row.time = timeOf(item.at)
      before = item.at
      if (last?.item.kind === "prompt" && !row.time && !item.images.length && !item.files.length) {
        row.above = RUN
        row.joins = "above"
        if (last.item.text) last.joins = last.joins ? "above below" : "below"
      }
    } else if (item.kind === "text" && last?.item.kind === "text") row.above = PARAGRAPH
    // With more before it, it is not the first one.
    if (!last && !earlier) row.above = 0
    rows.push(row)
  }
  for (const row of rows) {
    const list = nested.get(row.id)
    if (list) row.nested = listOf(row.item, list)
    if (row.pictures) row.pictures = listOf(row.item, row.pictures)
  }
  const all = folded(rows)
  if (running)
    for (const row of all.slice(
      Math.max(
        0,
        all.findLastIndex(({ item }) => item.kind === "prompt"),
      ),
    ))
      row.running = true
  const last = all.at(-1)
  if (last) last.live = running
  if (last?.item.kind === "notice" && last.item.about !== undefined && !running && !timeline.cut) last.fails = true
  if (last?.steps && isStill(timeline, last)) last.still = timeline.at
  return all
}

const MINUTE = 60_000
let made: { at: number; timeOf: (at: number) => string } | undefined

/** "15:40", or "Dec 24, 09:00" on another day. */
export const timeOf = (at: number) => clock()(at)

/** Formatters are slow to make, and an answer is drawn many times a second. They are not for good, as people travel. */
function clock(): (at: number) => string {
  const since = Date.now() - (made?.at ?? 0)
  if (!made || since < 0 || since > MINUTE) made = { at: Date.now(), timeOf: newClock() }
  return made.timeOf
}

function newClock(): (at: number) => string {
  const look = { hour: "2-digit", minute: "2-digit", hourCycle: "h23" } as const
  const today = new Intl.DateTimeFormat("en-US", look)
  const earlier = new Intl.DateTimeFormat("en-US", { ...look, month: "short", day: "numeric" })
  const now = new Date().toDateString()
  return (at) => (new Date(at).toDateString() === now ? today : earlier).format(at)
}
