import { timeOf } from "@veynode/ui"

import { cameToNothing, editsIn, runs, type Step, textOf } from "./steps"
import { type ImageItem, type TextItem, type Timeline, type TimelineItem, waits } from "./timeline"

/** A prompt this long after the one before has its time above it. */
const PAUSE = 60 * 60 * 1000

/**
 * The air above a row, by the one before it. A paragraph after a paragraph has more than words and work, and so has what
 * comes of a prompt. A prompt right after a prompt has less. The next turn stands apart: by 48px, of which the row at the
 * end of an answer has 32 (`TurnEnd`), and by 40 where there is none.
 */
const GAP = 16
const PARAGRAPH = 20
const ANSWER = 20
const TURN = 40
const RUN = 4
/** Of that the time above a prompt brings so much itself (`TimeMark`). */
const TIME = 8

/** One line of the list. The list draws a row again only when a field of it is another one. */
export type Row = {
  id: string
  item: TimelineItem
  /**
   * Of several steps in a row, which are one line: all of them. `item` is the first. Of the last one while more may come
   * also when it is alone.
   */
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
  /** So does this line of steps, or this thought, though nothing in it runs: when the last thing came. */
  still?: number | undefined
  /**
   * Its turn ended with it, and this is what the agent said last in that: from the last thing it did on. Under it is the
   * row to copy that.
   */
  ends?: TextItem[] | undefined
  /** When that was, if the log says it. */
  endedAt?: number | undefined
  /** No answer comes after that one. */
  latest?: boolean | undefined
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
  item.kind === "shown" ||
  item.kind === "question" ||
  item.kind === "takeover" ||
  item.kind === "secret" ||
  item.kind === "notice" ||
  (item.kind === "tool" && item.ask !== undefined)

const NONE: TimelineItem[] = []

/** The last list of what is in a call, beside a picture or before words: the same one again while nothing in it changed. */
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
  if (item.kind !== "tool" || item.app || item.workflow || item.card || waits(item) || nested.some(waits))
    return undefined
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

/** All that was done between two things that are said is one row. A single step stays as it is once no more can come. */
function folded(rows: Row[], running: boolean): Row[] {
  const all: Row[] = []
  let run: { row: Row; step: Step }[] = []
  const end = (grows = false) => {
    const first = run[0]?.row
    if (first && (run.length > 1 || grows) && run.some(({ step }) => step.item.kind === "tool"))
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
  end(running)
  return all
}

const isWords = ({ item }: Row) => item.kind === "text" || item.kind === "notice"

/**
 * Finds the rows that turns end with. Only words have something to copy, and what is said of the turn under them, as that
 * it was stopped. What comes after a step, or after an answer of the person's, is what the agent said last.
 */
function endTurns(rows: Row[], isOver: boolean): Row | undefined {
  let words: TextItem[] = []
  let latest: Row | undefined
  const end = (row: Row | undefined, at?: number) => {
    const last = words.at(-1)
    if (row && last && isWords(row)) {
      row.ends = listOf(last, words)
      row.endedAt = at
      latest = row
    }
    words = []
  }
  for (const [i, row] of rows.entries()) {
    const { item } = row
    // It began a turn, so the one before is over, also where the log does not say when. One that waited may have come in
    // the middle of a turn.
    if (item.kind === "prompt" && !item.waited) end(rows[i - 1])
    if (item.kind === "text") words.push(item)
    else if (row.steps || item.kind === "tool" || item.kind === "question" || item.kind === "prompt") words = []
    if ((item.kind === "text" || item.kind === "notice") && item.turnEndedAt !== undefined) end(row, item.turnEndedAt)
  }
  if (isOver) end(rows.at(-1))
  return latest
}

/** The air between a row and what the agent does next. */
export const airUnder = (row: Row | undefined) => (row?.item.kind === "prompt" ? ANSWER : GAP)

function airAbove({ item, time, joins }: Row, before: Row | undefined): number {
  if (item.kind === "text" && before?.item.kind === "text") return PARAGRAPH
  if (item.kind !== "prompt") return airUnder(before)
  if (joins?.startsWith("above")) return RUN
  const air = !before || before.ends || before.item.kind === "prompt" ? GAP : TURN
  return time === undefined ? air : air - TIME
}

/** The agent does nothing until it is answered. What the person does by hand, or is asked to give, is beside its work. */
const holdsUp = (item: TimelineItem) => item.kind !== "takeover" && item.kind !== "secret" && waits(item)

/** Whether an item shows by itself that work goes on. */
const busy = (item: TimelineItem | undefined) =>
  item?.kind === "notice"
    ? item.summary === "running"
    : (item?.kind === "tool" || item?.kind === "thought") && runs({ item })

/** The agent works, and nothing says so: nothing that it does runs, and it does not wait for an answer. */
export const isStill = ({ running, items, cut }: Timeline, end: Row | undefined): boolean =>
  running && !(end?.steps?.some(runs) ?? busy(end?.item)) && ![...items, ...(cut ?? [])].some(holdsUp)

/**
 * Whether nothing came yet of what the agent was asked, or asked anew. What it was told while it worked is only one more
 * thing it knows: that is not waited for.
 */
export function isUnanswered({ running, items }: Timeline): boolean {
  if (!running) return false
  const newest = items.at(-1)
  if (newest?.kind === "notice") return newest.past === true
  if (newest?.kind !== "prompt") return false
  if (!newest.waited) return true
  const before = items.findLast(({ kind }) => kind !== "prompt")
  return !before || ((before.kind === "text" || before.kind === "notice") && before.turnEndedAt !== undefined)
}

/** It asked the person something, and does not any more: its card went, and a line or two is in its place. */
const hasAsked = (item: TimelineItem) => {
  if (item.kind === "tool")
    return item.ask !== undefined && (!waits(item) || item.status === "stopped" || item.status === "unknown")
  return (item.kind === "question" || item.kind === "takeover" || item.kind === "secret") && !waits(item)
}

/**
 * What the talk keeps its height for (`holdsRoom` of `MessageList`). `by` is another id with each card that goes: that of
 * a failure after which it was asked to go on, and those that asked the person something. What comes next fills the
 * room, so the talk does not come down with each answer and go up again. A prompt that waited comes in the middle of the
 * work, and begins no `turn`.
 */
export function roomHeldFor({ items, cut }: Timeline): { turn?: string | undefined; by?: string | undefined } {
  // The end is not here: the room would be in the middle of the talk.
  if (cut) return {}
  const at = items.findLastIndex((item) => item.kind === "prompt" && !item.waited)
  const turn = items.slice(at + 1)
  const failed = turn.findLast((item) => item.kind === "notice" && item.past)
  const asked = turn.filter(hasAsked).length
  return { turn: items[at]?.id, by: failed || asked > 0 ? `${failed?.id ?? ""} ${asked}` : undefined }
}

/** The rows of a session: its own items, with those of its subagents under the calls that started them. */
export function rowsOf(timeline: Timeline): Row[] {
  const { items, running, earlier } = timeline
  const byId = new Map(items.map((item) => [item.id, item]))
  const asked = new Set(items.flatMap((item) => (item.kind === "question" && item.toolCallId ? [item.toolCallId] : [])))
  const nested = new Map<string, TimelineItem[]>()
  const rows: Row[] = []
  let before = earlier?.promptAt ?? Number.NEGATIVE_INFINITY
  for (const item of items) {
    // The question is drawn in the place of the call that asks it.
    if (item.kind === "tool" && asked.has(item.id)) continue
    if (item.kind === "notice" && item.past) continue
    if (item.kind === "tool" && item.forFile) continue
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
      above: 0,
      joins: undefined,
      news: isNews(item),
    }
    if (item.kind === "prompt") {
      if (item.at - before > PAUSE) row.time = timeOf(item.at)
      before = item.at
      if (last?.item.kind === "prompt" && !row.time && !item.images.length && !item.files.length) {
        row.joins = "above"
        if (last.item.text) last.joins = last.joins ? "above below" : "below"
      }
    }
    rows.push(row)
  }
  for (const row of rows) {
    const list = nested.get(row.id)
    if (list) row.nested = listOf(row.item, list)
    if (row.pictures) row.pictures = listOf(row.item, row.pictures)
  }
  const all = folded(rows, running)
  if (running)
    for (const row of all.slice(
      Math.max(
        0,
        all.findLastIndex(({ item }) => item.kind === "prompt"),
      ),
    ))
      row.running = true
  // Where the rows stop before the end, nobody can see here how that turn goes on, or what the last answer is.
  const latest = endTurns(all, !running && !timeline.cut)
  if (latest && !timeline.cut) latest.latest = true
  // The first one has none, unless there is more before it.
  for (const [i, row] of all.entries()) if (i > 0 || earlier) row.above = airAbove(row, all[i - 1])
  const last = all.at(-1)
  if (last) last.live = running
  if (last?.item.kind === "notice" && last.item.about !== undefined && !running && !timeline.cut) last.fails = true
  if (last && (last.steps || last.item.kind === "thought") && isStill(timeline, last)) last.still = timeline.at
  return all
}

/** One of the files that a call changed, where it changed several: each has a line of its own. */
export const fileId = (itemId: string, index: number) => `${itemId} ${index}`

/** What a line of steps stands for. */
export type OpenedLine = Pick<Row, "live" | "running" | "still"> & {
  /** Several that are one line, or one that is a line by itself. */
  steps: Step[]
  isFolded: boolean
  /** Which of the files of its call it is about. */
  file?: number | undefined
}

/**
 * The line that has a step in it, by the id the step was opened with (`onSteps`): its item's, or a `fileId`. A step that
 * was by itself may be one of several by now, and not the first of them, as when more of the log was read. One of a
 * subagent stays by itself.
 */
export function openedIn(rows: Row[], id: string): OpenedLine | undefined {
  const isIt = (item: TimelineItem) => item.id === id || fileOf(item, id) !== undefined || hadFile(item, id)
  for (const { item, nested, steps, live, running, still } of rows) {
    const own = steps ?? (isStep(item) ? [{ item, nested }] : [])
    const at = { live, running, still }
    const step = own.find((one) => isIt(one.item))
    if (step)
      return { ...at, steps: own, isFolded: steps !== undefined, file: steps ? undefined : fileOf(step.item, id) }
    const inner = own.flatMap((one) => one.nested).find(isIt)
    if (inner && isStep(inner))
      return { ...at, steps: [{ item: inner, nested: NONE }], isFolded: false, file: fileOf(inner, id) }
  }
  return undefined
}

/** Whether the timeline has the steps of a line in it. */
export const hasSteps = (timeline: Timeline, id: string): boolean => openedIn(rowsOf(timeline), id) !== undefined

const isStep = (item: TimelineItem): item is Step["item"] => item.kind === "tool" || item.kind === "thought"

function fileOf(item: TimelineItem, id: string): number | undefined {
  if (item.kind !== "tool" || !id.startsWith(item.id)) return undefined
  const index = editsIn(item).findIndex((_, i) => fileId(item.id, i) === id)
  return index === -1 ? undefined : index
}

/** A call that fails or is stopped may tell of no files any more. */
const hadFile = (item: TimelineItem, id: string): boolean =>
  item.kind === "tool" && cameToNothing(item) && id.replace(/ \d+$/, "") === item.id
