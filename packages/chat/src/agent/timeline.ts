import type {
  ContentBlock,
  Earlier,
  LaterPart,
  LinkedSizes,
  LogPart,
  Mention,
  NamedPicture,
  PermissionOption,
  PlanEntry,
  SecretAsk,
  Given,
  SessionEvent,
  SessionUpdate,
  Takeover,
  ToolCallContent,
  ToolCallLocation,
  ToolCallUpdate,
  ToolKind,
  Workflow,
} from "@veynode/protocol"
import {
  type Answer,
  pathIn,
  beginningOf,
  inputOf,
  isLong,
  linkedSizesOf,
  type VideoLook,
  videoLookOf,
  mentionsOf,
  type AskCard,
  askCardOf,
  metaOf,
  namedPictureOf,
  outlivesTurn,
  patchIn,
  readLetter,
  readSelection,
  stepPictureOf,
  withoutLong,
  writtenDiff,
} from "@veynode/protocol"
import type { StickerKind } from "@veynode/ui"

import type { ChatApp } from "../apps/bridge"
import { noticeOf, type Trouble } from "./failures"
import { readPrompt, shortened, shortOf, wasStopped, wasSummarised } from "./prompt-text"
import { type Field, fieldsOf } from "./question-fields"

/**
 * An agent's session as its page draws it: the log (ACP's updates and what Veynode adds) put together into
 * the things a person sees. Nothing here knows React.
 */
export type Timeline = {
  /** The last entry of the log that is in it, and when that was. */
  seq: number
  at?: number | undefined
  /** A turn is running. */
  running: boolean
  items: TimelineItem[]
  /** It does not begin with the log: what there is before it. */
  earlier?: Earlier | undefined
  /** Nor does it end with it: what comes after the items is left out, but for what runs there, waits or was the last, and the App that `lastApp` finds. */
  cut?: TimelineItem[] | undefined
  /** With `cut`: the entry of the log that what is left out begins with. */
  later?: number | undefined
  /** With `cut`: the last entry there was when something came that is left out, and that the bench wants (`isAbout`). */
  missing?: number | undefined
}

type Base = {
  id: string
  /** The entry of the log that began it. */
  seq: number
  /** The tool call it belongs to, when a subagent said or did it. */
  parent?: string | undefined
}

export type PromptItem = Base & {
  kind: "prompt"
  at: number
  text: string
  /** The beginning of a long text: what is shown of it at first. */
  short?: string | undefined
  images: Picture[]
  files: SentFile[]
  /** What is named in the text after an @, as far as the node knew it. */
  mentions?: Mention[] | undefined
  /** It waited under the talk before the agent read it: it does not come from the composer. */
  waited?: boolean | undefined
  /** Another chat wrote it, or it is a command that ran: it cannot be sent once more, another way. */
  fixed?: true | undefined
}
export type TextItem = Base & {
  kind: "text"
  messageId: string | null
  text: string
  /** Of the pictures it shows from the disk. */
  sizes?: LinkedSizes | undefined
  /** The turn ended with it, and that was then. */
  turnEndedAt?: number | undefined
}
export type ImageItem = Base & { kind: "image"; image: Picture }
/** What the agent made for the person to see. It has either a `path` or a `url`. */
export type ShownItem = Base & {
  kind: "shown"
  name: string
  title?: string | undefined
  size?: number | undefined
  path?: string | undefined
  url?: string | undefined
  /** It is a video, of which there is a picture to show. */
  video?: VideoLook | undefined
}
export type ThoughtItem = Base & { kind: "thought"; text: string; startedAt: number; endedAt?: number | undefined }
export type PlanItem = Base & { kind: "plan"; entries: PlanEntry[] }
export type NoticeItem = Base & {
  kind: "notice"
  /** `waiting`: the work is not done, but nothing broke. `error`: something did. */
  tone: "info" | "waiting" | "error"
  title: string
  detail?: string | undefined
  /** The context was summarised here, or is being: a line across the talk, as a time is. */
  summary?: "running" | "done" | undefined
  /** Since when it is being summarised. */
  startedAt?: number | undefined
  /** The chat that it is about, and leads to. */
  chat?: { id: string; title: string } | undefined
  /** A turn failed with it. */
  about?: Trouble | undefined
  /** What the agent said of it itself. */
  words?: string | undefined
  /** When there is more of what is used up. */
  /** The person can sign in to the agent from here. */
  canSignIn?: true | undefined
  /** With another key than it has. */
  hasKey?: true | undefined
  signsInTo?: string | undefined
  /** Another model may work. */
  needsModel?: true | undefined
  resetsAt?: number | undefined
  /** The turn went on after all: it is not shown any more. */
  past?: true | undefined
  /** As of a text. */
  turnEndedAt?: number | undefined
}
export type QuestionItem = Base & {
  kind: "question"
  /** The tool call that asks: the question is drawn in its place. */
  toolCallId?: string | undefined
  message: string
  fields: Field[]
  /** The answer by field; null when it was declined or nobody answered. Undefined while it waits. */
  answer?: Record<string, string | number | boolean | string[]> | null | undefined
}
export type TakeoverItem = Base & {
  kind: "takeover"
  takeover: Takeover
  /** What the person said of it. `ended`: its command did, and nobody said how. Undefined while the agent waits. */
  answer?: "done" | "ended" | "failed" | "skipped" | "declined" | undefined
}
export type SecretItem = Base & {
  kind: "secret"
  secret: SecretAsk
  /** Whether it is in its place. Undefined while the agent waits for it. */
  answer?: "done" | "failed" | "skipped" | undefined
}
export type ToolItem = Base & {
  kind: "tool"
  title: string
  toolKind: ToolKind
  /**
   * `stopped`: the turn ended before it did. `unknown`: it ran when this was read, which may be long ago. ACP's pending
   * and in_progress are both `running`: agents do not keep them apart.
   */
  status: "running" | "completed" | "failed" | "stopped" | "unknown"
  /** When it began, or was allowed to. */
  startedAt: number
  content: ToolCallContent[]
  /** Those that one of Veynode's own tools gave. */
  pictures?: Picture[] | undefined
  locations: ToolCallLocation[]
  /** The command it runs, when it runs one. */
  command?: string | undefined
  /** What that is for, in the agent's words. */
  purpose?: string | undefined
  /** All it writes into a file, when it says so. */
  written?: string | undefined
  /** What the command printed. */
  output?: string | undefined
  exitCode?: number | undefined
  /**
   * Its long texts are not here, only how they begin (see `withoutLong`): it has ended. The last entry of the log about
   * it, so another number is another text.
   */
  more?: number | undefined
  ask?: Ask | undefined
  /** It is a question about something of Veynode's own, which has a card. */
  card?: AskCard | undefined
  /** The App it brought, which is shown in its place. */
  app?: ChatApp | undefined
  /** The person opened that App by themselves: no call of the agent's brought it. */
  byPerson?: boolean | undefined
  /** To look at a file: that one's page opens it again, so it has no card here. */
  forFile?: boolean | undefined
  /** The App that did it, and not the agent. */
  byApp?: string | undefined
  /** It does not end with the turn. */
  outlives?: boolean | undefined
  /** The workflow it started, as the log has it: how that began or how it ended. */
  workflow?: Workflow | undefined
}

/** A call that started a workflow. */
export type WorkflowItem = ToolItem & { workflow: Workflow }
export const isWorkflow = (item: TimelineItem): item is WorkflowItem =>
  item.kind === "tool" && item.workflow !== undefined

/** `named`: it is not here, and this is what to ask for it with. */
export type Picture = { data: string; mimeType: string; named?: NamedPicture | undefined }
export type SentFile = {
  name: string
  size?: number | undefined
  /** It is no file, but what an App said: the MCP server that is from. */
  app?: string | undefined
  /** Where it is, of one that was sent: the node reads that for a page. */
  at?: string | undefined
  /** It is a video, of which there is a picture to show. */
  video?: VideoLook | undefined
  /** Where it is, when it was only named. */
  path?: string | undefined
  detail?: string | undefined
  sticker?: StickerKind | undefined
  /** What shows it, by the places in the message's `images`: these are drawn in its card. */
  pictures?: number[] | undefined
  /** It is no file, but a text the agent got, such as an element of a page. It opens to that. */
  opens?: SentText | undefined
  /** It is no file, but a command that the person ran. */
  ran?: Ran | undefined
}
export type SentText = {
  as: "terminal" | "html" | "text"
  sticker?: StickerKind | undefined
  /** What it is, in a few words. */
  detail: string
  text: string
}
/** `command` is empty where only what was printed is known. `short`: how both begin, when they are long. */
export type Ran = { command: string; output: string; short?: Pick<Ran, "command" | "output"> | undefined }
export type Ask = {
  requestId: string
  options: PermissionOption[]
  /** Undefined while it waits. */
  answer?: "allowed" | "declined" | "cancelled" | undefined
}

export type TimelineItem =
  | PromptItem
  | TextItem
  | ImageItem
  | ShownItem
  | ThoughtItem
  | PlanItem
  | NoticeItem
  | QuestionItem
  | TakeoverItem
  | SecretItem
  | ToolItem

export const emptyTimeline: Timeline = { seq: 0, running: false, items: [] }

/** The timeline of a part of the log. */
export const partOf = ({ events, earlier }: LogPart): Timeline =>
  extend(earlier ? { seq: earlier.seq - 1, running: earlier.running, items: [], earlier } : emptyTimeline, events)

/** These end where the next part of the log begins: what was thought last does as well. */
const thoughtUntil = (items: TimelineItem[], at: number | undefined) =>
  items.map((item) => (item.kind === "thought" && item.endedAt === undefined ? { ...item, endedAt: at } : item))

/** The timeline with the part of the log that comes before it. None of its own items goes or changes. */
export function precede(timeline: Timeline, part: LogPart): Timeline {
  const { items, earlier } = partOf(part)
  const before = thoughtUntil(items, timeline.earlier?.at)
  // A turn has one plan. The later one says how it is now, and stays where the reader may have it before them.
  const plan = before.findLastIndex(({ kind }) => kind === "plan" || kind === "prompt")
  const later = timeline.items.find(({ kind }) => kind === "plan" || kind === "prompt")
  if (before[plan]?.kind === "plan" && later?.kind === "plan") before.splice(plan, 1)
  return { ...timeline, items: [...before, ...timeline.items], earlier }
}

function handedBack(answer: Given): TakeoverItem["answer"] {
  if (answer.kind === "decline" && answer.refused) return "declined"
  if (answer.kind !== "handed_back") return "skipped"
  if ("ended" in answer) return "ended"
  return answer.done ? "done" : "failed"
}

/** Whether an item asks the person something, and has no answer yet. */
export const waits = (item: TimelineItem) =>
  item.kind === "question" || item.kind === "takeover" || item.kind === "secret"
    ? item.answer === undefined
    : item.kind === "tool" && item.ask !== undefined && item.ask.answer === undefined

const goesOn = (item: TimelineItem) => waits(item) || (item.kind === "tool" && item.status === "running")

/** What the node picks of all of a chat (`pick` of its `acp/parts.ts`), of what the page has itself. */
export const isAbout = {
  edits: (item: TimelineItem) => item.kind === "tool" && item.content.some(({ type }) => type === "diff"),
  pictures: (item: TimelineItem) =>
    item.kind === "image" ||
    (item.kind === "prompt" && item.images.length > 0) ||
    (item.kind === "tool" && item.pictures !== undefined),
  apps: (item: TimelineItem) => item.kind === "tool" && item.app !== undefined,
}
const isPicked = (item: TimelineItem) => Object.values(isAbout).some((is) => is(item))

/** The timeline with no more than its first `most` items, for a page that has too much of it. */
export function cutAfter(timeline: Timeline, most: number): Timeline {
  const out = [...timeline.items.slice(most), ...(timeline.cut ?? [])]
  // What comes goes on from these, not from the last ones that are shown. A subagent may work on after its call ended.
  const prompt = out.findLast(({ kind }) => kind === "prompt")
  const last = new Map(out.map((item) => [item.parent, item]))
  const app = out.findLast(bringsApp)
  const cut = out.filter((item) => goesOn(item) || item === prompt || item === app || last.get(item.parent) === item)
  const later = timeline.items[most]?.seq ?? timeline.later
  return { ...timeline, items: timeline.items.slice(0, most), cut, later, missing: timeline.missing ?? timeline.seq }
}

/** The timeline that was cut, with the part of the log that comes after its items. */
export function follow(timeline: Timeline, { events, later }: LaterPart): Timeline {
  const { items, cut = [], later: from = 1 } = timeline
  const all = extend({ ...timeline, seq: from - 1, cut: undefined }, events)
  // Its own items have in them what this part says of them.
  const came = all.items.slice(items.length)
  if (later === undefined) return { ...all, items: [...items, ...came] }
  const known = new Set(came.map(({ id }) => id))
  return {
    ...timeline,
    items: [...items, ...thoughtUntil(came, later.at)],
    cut: cut.filter(({ id }) => !known.has(id)),
    later: later.seq,
  }
}

/** Whether something with this id is among them: a call, a question or an App. */
export const isIn = (items: TimelineItem[], id: string): boolean =>
  items.findLast(
    (item) => item.id === id || (item.kind === "tool" && (item.ask?.requestId === id || item.app?.id === id)),
  ) !== undefined

/**
 * What these entries are about that is from before the timeline, such as the call of a subagent that began long ago: the
 * timeline has to begin there. Of one that was cut nobody can say it: it may be in what was left out. `strangers` are
 * nowhere in the log: a skill that runs by itself names a call that nobody made.
 */
export function goesBack(
  { items, earlier, cut }: Timeline,
  events: SessionEvent[],
  strangers: ReadonlySet<string>,
): string | undefined {
  if (!earlier || cut) return undefined
  const known = new Set(strangers)
  const older = (id: string | undefined) => (id === undefined || known.has(id) || isIn(items, id) ? undefined : id)
  const olderIn = (event: SessionEvent): string | undefined => {
    switch (event.type) {
      case "update": {
        const { update } = event
        const parent = older(parentOf(update._meta))
        if (parent !== undefined || !("toolCallId" in update)) return parent
        const id = update.sessionUpdate === "tool_call_update" ? older(update.toolCallId) : undefined
        known.add(update.toolCallId)
        return id
      }
      case "permission":
        // A call that nobody named before is a new one: one that runs is never before the timeline.
        known.add(event.toolCall.toolCallId).add(event.requestId)
        return older(parentOf(event.toolCall._meta))
      case "question":
      case "takeover":
      case "secret":
        known.add(event.requestId)
        return undefined
      case "app":
        known.add(event.app.toolCallId ?? event.app.id).add(event.app.id)
        return undefined
      case "answer":
        return older(event.requestId)
      case "app_result":
        return older(event.appId)
      default:
        return undefined
    }
  }
  for (const event of events) {
    const id = olderIn(event)
    if (id !== undefined) return id
  }
  return undefined
}

/**
 * The timeline with more of the log in it. Entries it has already are left out; items that did not change stay the same
 * objects. What a tool brought back can be a whole file: of a call that has ended only the beginning is kept.
 */
export function extend(timeline: Timeline, events: SessionEvent[]): Timeline {
  const { items, cut, later, missing } = timeline
  if (cut) {
    const known = [...items, ...cut]
    const all = extend({ ...timeline, items: known, cut: undefined }, events)
    // Also one that is not left out yet, but has changed.
    const isMissing = all.items.some((item, i) => item !== known[i] && isPicked(item))
    return { ...cutAfter(all, items.length), later, missing: isMissing ? all.seq : missing }
  }
  const next = grown(timeline, events)
  /** The last entry about each call: the same one, however much of the log comes at once. */
  const last = new Map<string, number>()
  for (const event of events) {
    const said = event.type === "permission" ? event.toolCall : event.type === "update" ? event.update : undefined
    if (said && "toolCallId" in said) last.set(said.toolCallId, event.seq)
  }
  // Items come behind the others or in the place of one.
  next.items = next.items.map((item, i) =>
    item === timeline.items[i] || item.kind !== "tool" ? item : withoutLongTexts(item, last.get(item.id) ?? next.seq),
  )
  return next
}

/** What the person has just sent, before the log has it. */
export type ComingPrompt = { id: string; at: number; content: ContentBlock[] }

/** With what was just sent at its end, as if the log had it. Its item has the same id then, and stays where it is. */
export function withComing(timeline: Timeline, coming: ComingPrompt[]): Timeline {
  if (coming.length === 0 || timeline.cut) return timeline
  const { seq } = timeline
  const all = extend(
    timeline,
    coming.map((prompt, i) => ({ type: "prompt", seq: seq + 1 + i, ...prompt })),
  )
  // Its place in the log is not known yet, so nothing can be done with that.
  const items = all.items.map((item) =>
    item.kind === "prompt" && item.seq > seq ? { ...item, fixed: true as const } : item,
  )
  return { ...all, items }
}

/** With an answer of the person's that the log does not have yet. The same timeline where nothing here waits for it. */
export function withAnswer(timeline: Timeline, requestId: string, answer: Answer): Timeline {
  if (!isWaiting(timeline, requestId)) return timeline
  const next: Growing = { ...timeline, items: [...timeline.items], had: timeline.items.length, places: new Map() }
  add(next, { type: "answer", seq: timeline.seq, at: Date.now(), requestId, answer })
  return { ...timeline, items: next.items }
}

/** Whether this question is among the items, and not answered. */
export const isWaiting = ({ items }: Timeline, requestId: string): boolean =>
  items.some((item) => waits(item) && (item.kind === "tool" ? item.ask?.requestId : item.id) === requestId)

/** A timeline while entries are put into it. */
type Growing = Timeline & {
  /** How many items it had before. */
  had: number
  /** Where the calls are that these entries are about. */
  places: Map<string, number>
}

function grown(timeline: Timeline, events: SessionEvent[]): Timeline {
  const next: Growing = { ...timeline, items: [...timeline.items], had: timeline.items.length, places: new Map() }
  for (const event of events) {
    if (event.seq <= next.seq) continue
    next.seq = event.until ?? event.seq
    next.at = event.at
    add(next, event)
  }
  const { seq, at, running, items, earlier } = next
  return { seq, at, running, items, ...(earlier && { earlier }) }
}

/** Where a call is, or -1. A long log has thousands: only those from before these entries are looked through. */
function placeOf({ items, had, places }: Growing, id: string): number {
  const place = places.get(id)
  if (place !== undefined) return place
  for (let i = had - 1; i >= 0; i--) if (items[i]!.kind === "tool" && items[i]!.id === id) return i
  return -1
}

function withoutLongTexts(item: ToolItem, seq: number): ToolItem {
  // The text of a plan is always shown.
  if (item.status === "running" || item.toolKind === "switch_mode") return item
  const { content, more } = withoutLong(item.content)
  const cut = item.output !== undefined && isLong(item.output.length)
  if (!more && !cut && content === item.content && item.written === undefined) return item
  return {
    ...item,
    content,
    written: undefined,
    ...(cut && { output: beginningOf(item.output!) }),
    ...((more || cut) && { more: item.more ?? seq }),
  }
}

/** The long texts of a call. */
export type Whole = Pick<ToolItem, "content" | "output">

/** They are in what the log has of the call. */
export function wholeOf(events: SessionEvent[]): Whole {
  const call = grown(emptyTimeline, events).items.find((item) => item.kind === "tool")
  return { content: call?.content ?? [], output: call?.output }
}

const wordsOf = (content: ContentBlock[]) =>
  content.flatMap((block) => (block.type === "text" ? [block.text] : [])).join("\n")

/**
 * The pictures that belong to an element or a window, which stands before them: by its text, their places. Several can
 * have the same text, as a window that was sent twice, and are in their order.
 */
function ownPictures(content: ContentBlock[]): Map<string, number[][]> {
  const own = new Map<string, number[][]>()
  let image = 0
  let left = 0
  let places: number[] = []
  for (const block of content) {
    if (block.type === "image") {
      if (left-- > 0) places.push(image)
      image++
      continue
    }
    const selection = block.type === "text" ? readSelection(block.text) : undefined
    left = (selection && "pictures" in selection && selection.pictures) || 0
    if (left > 0 && block.type === "text") own.set(block.text, [...(own.get(block.text) ?? []), (places = [])])
  }
  return own
}

/** The pictures that stand by themselves, with their places. */
export function loosePictures({ images, files }: Pick<PromptItem, "images" | "files">): [place: number, Picture][] {
  const own = new Set(files.flatMap(({ pictures = [] }) => pictures))
  return images.flatMap((image, i) => (own.has(i) ? [] : [[i, image] as [number, Picture]]))
}

const pathOf = (uri: string) => (uri.startsWith("file://") && URL.canParse(uri) ? pathIn(uri) : undefined)

/** What a prompt says, as it is drawn. */
export function saidIn(content: ContentBlock[]): Pick<PromptItem, "text" | "short" | "images" | "files" | "mentions"> {
  const images = content.flatMap((block) => (block.type === "image" ? [pictureOf(block)] : []))
  const { text, files } = readPrompt(wordsOf(content), images.length > 0, ownPictures(content))
  const mentions = content.flatMap(mentionsOf)
  return {
    text,
    short: shortOf(text),
    images,
    ...(mentions.length > 0 && { mentions }),
    files: [
      ...files,
      ...content.flatMap((block) =>
        block.type === "resource_link"
          ? [{ name: block.name, size: block.size ?? undefined, at: pathOf(block.uri), video: videoLookOf(block) }]
          : [],
      ),
    ],
  }
}

function add(timeline: Growing, event: SessionEvent): void {
  const base = { id: String(event.seq), seq: event.seq }
  switch (event.type) {
    case "prompt": {
      if (event.again) return goOn(timeline)
      const all = wordsOf(event.content)
      if (wasStopped(all)) return push(timeline, { ...base, kind: "notice", tone: "info", title: "Stopped" }, event.at)
      if (wasSummarised(all))
        return push(timeline, { ...base, kind: "notice", tone: "info", title: SUMMARISED, summary: "done" }, event.at)
      timeline.running = true
      const said = saidIn(event.content)
      if (putOutput(timeline, said)) return
      // What an App said went along with it.
      const fixed = said.files.some(({ ran }) => ran) || event.content.some(isLetter)
      const files = [...said.files, ...(event.apps ?? []).map((name) => ({ name, app: serverOf(timeline, name) }))]
      return push(
        timeline,
        {
          ...base,
          id: event.id ?? base.id,
          kind: "prompt",
          at: event.at,
          ...said,
          files,
          ...(event.waited && { waited: true }),
          ...(fixed && { fixed }),
        },
        event.at,
      )
    }
    case "update":
      return update(timeline, event.update, base, event.at)
    case "permission": {
      const { toolCall, options, requestId } = event
      return tool(timeline, toolCall, base, event.at, { requestId, options })
    }
    case "question": {
      const { toolCallId, message, schema } = event
      return push(
        timeline,
        { ...base, id: event.requestId, kind: "question", toolCallId, message, fields: fieldsOf(schema) },
        event.at,
      )
    }
    case "takeover":
      return push(timeline, { ...base, id: event.requestId, kind: "takeover", takeover: event.takeover }, event.at)
    case "secret":
      return push(timeline, { ...base, id: event.requestId, kind: "secret", secret: event.secret }, event.at)
    case "answer": {
      const { requestId, answer } = event
      return change(timeline, (item) => {
        if (item.kind === "takeover" && item.id === requestId) return { ...item, answer: handedBack(answer) }
        if (item.kind === "secret" && item.id === requestId)
          return { ...item, answer: answer.kind !== "given" ? "skipped" : answer.done ? "done" : "failed" }
        if (item.kind === "question" && item.id === requestId)
          return { ...item, answer: answer.kind === "form" ? answer.content : null }
        if (item.kind !== "tool" || item.ask?.requestId !== requestId) return undefined
        const chosen = answer.kind === "option" && item.ask.options.find((o) => o.optionId === answer.optionId)
        return {
          ...item,
          startedAt: event.at,
          // An agent says itself how its call ended. The App may be gone, or the node was.
          ...(!chosen && item.outlives && { status: "stopped" as const }),
          ask: {
            ...item.ask,
            answer: !chosen ? "cancelled" : chosen.kind.startsWith("allow") ? "allowed" : "declined",
          },
        }
      })
    }
    case "app": {
      const { id, toolCallId, title, server, input, tool: name, file } = event.app
      // The agent's call may come after its App, and then finds it here.
      const step = { toolCallId: toolCallId ?? id, title }
      if (placeOf(timeline, step.toolCallId) < 0) tool(timeline, step, base, event.at)
      return change(timeline, (item) =>
        item.kind === "tool" && item.id === step.toolCallId
          ? {
              ...item,
              app: { id, title, server, input, call: { id: item.id, tool: name } },
              ...(toolCallId === undefined && { byPerson: true }),
              ...(file !== undefined && { forFile: true }),
            }
          : undefined,
      )
    }
    case "app_result": {
      const { appId, result } = event
      return change(timeline, (item) => {
        if (item.kind !== "tool" || item.app?.id !== appId) return undefined
        // Without a call of the agent's, nobody else says that it is done.
        const alone = item.id === appId && { status: result ? ("completed" as const) : ("failed" as const) }
        return { ...item, ...alone, app: { ...item.app, result } }
      })
    }
    case "turn_end": {
      if (event.stopReason === "cancelled") stop(timeline)
      finish(timeline, event.at)
      const ending = ENDINGS[event.stopReason]
      if (ending) push(timeline, { ...base, kind: "notice", ...ending }, event.at)
      return markEnd(timeline, event.at)
    }
    case "agent":
      return push(
        timeline,
        { ...base, kind: "notice", tone: "info", title: `${event.name} goes on from here` },
        event.at,
      )
    case "branch": {
      const chat = { id: event.sessionId, title: event.title }
      return push(
        timeline,
        { ...base, kind: "notice", tone: "info", title: `Branched from ${chat.title}`, chat },
        event.at,
      )
    }
    case "error":
      finish(timeline, event.at, true)
      push(timeline, { ...base, kind: "notice", ...noticeOf(event.message, event.failure) }, event.at)
      return markEnd(timeline, event.at)
  }
}

/**
 * The App that may run in the conversation itself: the last one that the agent brought, once its tool has done its work.
 * What a subagent brought is in the subagent's own steps. One that the person opened by themselves is no answer to
 * anything: it ends with its tab, and leaves its card.
 */
export function lastApp({ items, cut }: Timeline): ChatApp | undefined {
  const last = cut?.findLast(bringsApp) ?? items.findLast(bringsApp)
  return last?.app?.result && !last.app.result.isError ? last.app : undefined
}

const bringsApp = (item: TimelineItem): item is ToolItem =>
  item.kind === "tool" && item.app !== undefined && !item.byPerson && !item.parent

const SUMMARISED = "Context summarised"
const NOT_SUMMARISED = "The context could not be summarised"

/** What the adapters of Claude and Codex say of a summary, in a field of their own. */
const compactionIn = (meta: Meta) => metaOf(meta).jetbrains?.air.contextCompaction

/** "369K → 18K": what the context held before and after. Codex does not say it. */
function savedIn(meta: Meta): string | undefined {
  const { preTokens, postTokens } = compactionIn(meta) ?? {}
  if (typeof preTokens !== "number" || typeof postTokens !== "number") return undefined
  return `${tokens.format(preTokens)} → ${tokens.format(postTokens)}`
}
const tokens = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 0 })

/** Older versions of Claude Code tell what a command printed in a message of its own: it goes to the command. */
function putOutput(timeline: Growing, { text, files, images }: ReturnType<typeof saidIn>): boolean {
  const printed = files.length === 1 && !text && images.length === 0 ? files[0]?.ran : undefined
  const before = timeline.items.at(-1)
  if (printed?.command !== "" || before?.kind !== "prompt" || before.text) return false
  const last = before.files.at(-1)
  if (!last?.ran?.command || last.ran.output) return false
  const { command } = last.ran
  const { output } = printed
  const ran = { command, output, ...shortened(command, output) }
  replace(timeline, before, { ...before, files: [...before.files.slice(0, -1), { ...last, ran }] })
  return true
}

/** The ends of a turn that say something. The usual one, `end_turn`, does not. */
const ENDINGS: Record<string, Pick<NoticeItem, "tone" | "title" | "about"> | undefined> = {
  cancelled: { tone: "info", title: "Stopped" },
  max_tokens: { tone: "waiting", about: "length", title: "The answer was cut short" },
  max_turn_requests: { tone: "waiting", about: "length", title: "The agent reached its step limit" },
  refusal: { tone: "waiting", about: "refusal", title: "The model declined this request" },
}

function update(timeline: Growing, said: SessionUpdate, base: { id: string; seq: number }, at: number): void {
  const parent = parentOf(said._meta)
  switch (said.sessionUpdate) {
    case "agent_message_chunk": {
      const { content, messageId = null } = said
      if (content.type === "image")
        return push(timeline, { ...base, parent, kind: "image", image: pictureOf(content) }, at)
      if (content.type === "resource_link") {
        const { uri, name } = content
        const path = pathOf(uri)
        const shown = {
          name,
          title: content.title ?? undefined,
          size: content.size ?? undefined,
          video: videoLookOf(content),
        }
        const place = path === undefined ? { url: uri } : { path }
        return push(timeline, { ...base, parent, kind: "shown", ...shown, ...place }, at)
      }
      const text = textOf(content)
      if (!text) return
      const last = lastOf(timeline, parent)
      const sizes = linkedSizesOf(content)
      // The same message goes on, unless something came between its parts: without a name for it, also the turn's end.
      if (
        last?.kind === "text" &&
        (messageId && last.messageId ? last.messageId === messageId : last.turnEndedAt === undefined)
      )
        return replace(timeline, last, {
          ...last,
          text: last.text + text,
          sizes: sizes && last.sizes ? { ...last.sizes, ...sizes } : (sizes ?? last.sizes),
        })
      return push(timeline, { ...base, parent, kind: "text", messageId, text, sizes }, at)
    }
    case "agent_thought_chunk": {
      const text = textOf(said.content)
      const last = lastOf(timeline, parent)
      if (last?.kind === "thought") return replace(timeline, last, { ...last, text: last.text + text })
      return push(timeline, { ...base, parent, kind: "thought", text, startedAt: at }, at)
    }
    case "tool_call":
    case "tool_call_update":
      // For Codex it is a call as any other.
      if (compactionIn(said._meta)) return summarise(timeline, { ...said, id: said.toolCallId }, base, at)
      return tool(timeline, said, base, at)
    case "plan": {
      // One plan a turn: a change to it is a change where it stands.
      const turn = timeline.items.findLastIndex((item) => item.kind === "prompt")
      const plan = timeline.items.findLast((item, i): item is PlanItem => i > turn && item.kind === "plan")
      if (plan) return replace(timeline, plan, { ...plan, entries: said.entries })
      if (said.entries.length > 0) push(timeline, { ...base, kind: "plan", entries: said.entries }, at)
      return
    }
    case "notice": {
      const tone = said.severity === "error" ? "error" : said.severity === "warning" ? "waiting" : "info"
      return push(
        timeline,
        { ...base, kind: "notice", tone, title: said.title, detail: said.description ?? undefined },
        at,
      )
    }
    case "compaction_update":
      return summarise(timeline, { ...said, id: said.compactionId }, base, at)
    // What a later version of ACP adds is left out, not drawn wrong.
    default:
      return
  }
}

/** One line for each summary, which changes where it stands. */
function summarise(
  timeline: Growing,
  said: { id: string; status?: string | null; error?: string | null; _meta?: Meta },
  base: { id: string; seq: number },
  at: number,
): void {
  const id = `compaction-${said.id}`
  const known = timeline.items.find((item): item is NoticeItem => item.id === id && item.kind === "notice")
  const state: Pick<NoticeItem, "title" | "detail" | "summary" | "startedAt"> =
    said.status === "completed"
      ? // It is said more than once that it is done, and only one of them has the numbers.
        { title: SUMMARISED, detail: savedIn(said._meta) ?? known?.detail, summary: "done" }
      : said.status === "failed"
        ? { title: NOT_SUMMARISED, detail: said.error ?? undefined }
        : { title: "Summarising context…", summary: "running", startedAt: known?.startedAt ?? at }
  const item: NoticeItem = { ...base, id, kind: "notice", tone: "info", ...state, turnEndedAt: known?.turnEndedAt }
  if (known) replace(timeline, known, { ...item, seq: known.seq })
  else push(timeline, item, at)
}

function tool(timeline: Growing, said: ToolCallUpdate, base: { id: string; seq: number }, at: number, ask?: Ask): void {
  const id = said.toolCallId
  const place = placeOf(timeline, id)
  const known = timeline.items[place] as ToolItem | undefined
  const old: ToolItem = known ?? {
    ...base,
    id,
    parent: parentOf(said._meta),
    kind: "tool",
    title: "Tool",
    toolKind: "other",
    status: "running",
    startedAt: at,
    content: [],
    locations: [],
  }
  const toolKind = said.kind ?? old.toolKind
  const { app: byApp, workflow, more } = metaOf(said._meta).veynode ?? {}
  const card = askCardOf(said._meta) ?? old.card
  const { command, content: written, description } = inputOf(said.rawInput)
  const item: ToolItem = {
    ...old,
    title: titleOf(said.title || old.title, toolKind, said.locations ?? old.locations),
    toolKind,
    status:
      // Nobody answered, so it was never done.
      said.status === "failed" && old.ask?.answer === "cancelled"
        ? "stopped"
        : said.status === "completed" || said.status === "failed"
          ? said.status
          : said.status
            ? "running"
            : old.status,
    written: written ?? old.written,
    content: said.content ?? old.content,
    pictures: said.content ? picturesIn(said.content) : old.pictures,
    locations: said.locations ?? old.locations,
    command: commandOf(command) ?? old.command,
    // Claude has one for each command. Other tools have a field of this name for other things.
    purpose: (toolKind === "execute" || command !== undefined ? description?.trim() : undefined) || old.purpose,
    ...terminalOf(said._meta, old.output),
    ...(ask && { ask }),
    ...(card && { card }),
    ...((known?.more !== undefined || more === true) && { more: base.seq }),
    ...(typeof byApp === "string" && { byApp }),
    ...(outlivesTurn(said) && { outlives: true }),
    ...(workflow !== undefined && { workflow: workflow as Workflow }),
  }
  const { status, content } = item
  const path = item.locations[0]?.path
  const patch = patchIn(said.rawOutput)
  const diff = writtenDiff(
    { kind: toolKind, completed: status === "completed", path, written: item.written, patch },
    content,
  )
  if (diff) item.content = [diff]
  if (known) timeline.items[place] = item
  else push(timeline, item, at)
  timeline.places.set(id, known ? place : timeline.items.length - 1)
}

/** OpenCode only names its tool ("write"): then the file it is about says more. */
function titleOf(title: string, kind: ToolKind, locations: ToolCallLocation[]): string {
  const path = locations.length === 1 ? locations[0]?.path : undefined
  if (!path || kind === "execute" || !/^[a-z]+$/.test(title)) return title
  return `${title.charAt(0).toUpperCase()}${title.slice(1)} ${path}`
}

/** The turn that failed is asked for once more: what was said of that is over. */
function goOn(timeline: Growing): void {
  timeline.running = true
  const failed = timeline.items.findLast((item) => item.kind === "notice" && item.about !== undefined)
  if (failed?.kind === "notice") replace(timeline, failed, { ...failed, past: true })
}

const isLetter = (block: ContentBlock) => block.type === "text" && readLetter(block.text) !== undefined

/** The person stopped the turn. The agent says that what it was at has failed; it was stopped. */
function stop({ items }: Growing): void {
  for (let i = items.length - 1; i >= 0; i--) {
    const item = items[i]!
    if (item.kind !== "tool" || item.status !== "failed") return
    if (!item.outlives) items[i] = { ...item, status: "stopped" }
  }
}

/** As it is while nobody knows whether its turn goes on: nothing in it runs. */
export function atRest(timeline: Timeline): Timeline {
  const next: Growing = { ...timeline, items: [...timeline.items], had: 0, places: new Map() }
  // How long its last thought took nobody knows either.
  finish(next, 0, true, "unknown")
  // Nor whether an App still has a result to come.
  const items = next.items.map((item) =>
    item.kind === "tool" && item.app && item.app.result === undefined
      ? { ...item, app: { ...item.app, result: null } }
      : item,
  )
  return { ...timeline, running: next.running, items }
}

/** The turn is over: whatever still ran does not any more. `all`: nor does what outlives it. */
function finish(timeline: Growing, at: number, all = false, status: ToolItem["status"] = "stopped"): void {
  timeline.running = false
  // In place: a long log has many turns.
  for (const [i, item] of timeline.items.entries()) {
    if (item.kind === "tool" && item.status === "running" && (all || !item.outlives))
      timeline.items[i] = { ...item, status }
    if (item.kind === "thought" && item.endedAt === undefined) timeline.items[i] = { ...item, endedAt: at }
    if (item.kind === "notice" && item.summary === "running")
      timeline.items[i] = { ...item, title: NOT_SUMMARISED, summary: undefined, startedAt: undefined }
  }
}

/** What is said last in a turn keeps when that ended: more may come before the next prompt, such as another agent. */
function markEnd(timeline: Growing, at: number): void {
  const last = lastOf(timeline, undefined)
  if ((last?.kind === "text" || last?.kind === "notice") && last.turnEndedAt === undefined)
    replace(timeline, last, { ...last, turnEndedAt: at })
}

const lastOf = (timeline: Timeline, parent: string | undefined) =>
  timeline.items.findLast((item) => item.parent === parent)

function push(timeline: Timeline, item: TimelineItem, at: number): void {
  // A thought ends when something else begins.
  const last = lastOf(timeline, item.parent)
  if (last?.kind === "thought" && last.endedAt === undefined) replace(timeline, last, { ...last, endedAt: at })
  timeline.items.push(item)
}

function replace(timeline: Timeline, old: TimelineItem, item: TimelineItem): void {
  timeline.items[timeline.items.lastIndexOf(old)] = item
}

/** Changes the one item that `to` has another for: the last ones are asked first, as it is most often one of them. */
function change({ items }: Growing, to: (item: TimelineItem) => TimelineItem | undefined): void {
  for (let i = items.length - 1; i >= 0; i--) {
    const item = to(items[i]!)
    if (!item) continue
    items[i] = item
    return
  }
}

/** The `serverKey` of the App in the conversation that is called so. One that is not in it goes by its own name. */
function serverOf({ items, earlier }: Timeline, title: string): string {
  const app = items.findLast((item): item is ToolItem => item.kind === "tool" && item.app?.title === title)?.app
  return app?.server ?? new Map(earlier?.apps).get(title) ?? title
}

const pictureOf = (block: Extract<ContentBlock, { type: "image" }>): Picture => {
  const { data, mimeType } = block
  return { data, mimeType, named: namedPictureOf(block) }
}

function picturesIn(content: ToolCallContent[]): Picture[] | undefined {
  const pictures = content.flatMap((part) => stepPictureOf(part) ?? [])
  return pictures.length > 0 ? pictures.map(pictureOf) : undefined
}

/** A block as the Markdown it is written into. */
function textOf(block: ContentBlock): string {
  if (block.type === "text") return block.text
  if (block.type === "resource_link") return `[${block.title || block.name}](${block.uri})`
  return block.type === "resource" && "text" in block.resource ? block.resource.text : ""
}

type Meta = { [key: string]: unknown } | null | undefined

/** Claude's adapter says so which subagent an update is from. */
const parentOf = (meta: Meta): string | undefined => metaOf(meta).claudeCode?.parentToolUseId

/** Codex runs everything in a login shell. What it runs there is the title it gives. */
const commandOf = (command: string | undefined): string | undefined =>
  command === undefined || /^\S*\/(ba|z)?sh -lc /.test(command) ? undefined : command

/** A command's output, in the adapters' own fields: a `delta` goes behind what there is, the other replaces it. */
function terminalOf(meta: Meta, before: string | undefined): Pick<ToolItem, "output" | "exitCode"> {
  const { terminal_output: whole, terminal_output_delta: more, terminal_exit: exit } = metaOf(meta)
  const output = whole?.data ?? (more && (before ?? "") + more.data)
  return { ...(output !== undefined && { output }), ...(exit && { exitCode: exit.exit_code }) }
}
