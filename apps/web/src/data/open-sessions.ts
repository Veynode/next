import {
  type Around,
  type ComingPrompt,
  cutAfter,
  emptyTimeline,
  extend,
  follow,
  goesBack,
  isIn,
  partOf,
  precede,
  type Timeline,
  withAnswer,
} from "@veynode/chat/log"
import type {
  Answer,
  BenchTab,
  Earlier,
  Method,
  Params,
  PromptContent,
  Results,
  SessionEvent,
  SessionState,
} from "@veynode/protocol"

import { blocksOf, promptsIn, without } from "./coming"
import type { KeptTalks } from "./kept-talks"
import { Disconnected, isHidden } from "./link"
import { isFurtherUp, openAt, placeOf } from "./reading"

/** One session, for its page. */
export type SessionView = {
  timeline: Timeline
  /** What the person has just sent and the timeline does not have yet (`withComing`). */
  coming: ComingPrompt[]
  state: SessionState
  /** Its log is here. Until then the page does not know whether it is empty. */
  loaded: boolean
  /** What was said in it can be shown: its log is here, or what this browser kept of it while its computer is away. */
  readable: boolean
  /** The last entry that was there when the node was asked for them: what is new since the last visit is history too. */
  history: number
}

const EMPTY_STATE: SessionState = {
  starting: true,
  config: [],
  commands: [],
  usage: null,
  queue: [],
  tasks: [],
  notes: [],
  bench: { tabs: [], canReopen: false },
}
export const notLoaded: SessionView = {
  timeline: emptyTimeline,
  coming: [],
  state: EMPTY_STATE,
  loaded: false,
  readable: false,
  history: 0,
}

/** So many sessions stay read when nobody looks at them, the ones left last: going back to one of them shows it at once. */
const KEPT = 8

/**
 * A session with more items than this is read again without its beginning, unless the reader is up there: a page puts
 * all it has together again with every few words, and keeps it in its memory. The node gives about a third of it.
 */
const MOST_ITEMS = 800

/**
 * And no more than so many of one whose reader is further up, or a phone would close the page for the memory it takes:
 * its end is left out then, though not what is close to the reader, and read when they go there. All sessions together
 * that nobody looks at have no more either.
 */
const MOST_AWAY = 5000
/** Of these, on either side of the reader. More where all of them are only a few rows: what their list asks for. */
const AROUND = MOST_AWAY / 2

/**
 * What an agent does is drawn some fifteen times a second, and most of what a phone has to do meanwhile is that. This
 * often will do on a page under another one, and for a reader who does not see the end: for the bar at the side, and the
 * count of what is new. So it will in a page that the browser does not show. With the draw that shows it again it is up
 * to date.
 */
export const UNSEEN_MS = 3000

/** A page that is hidden for this long does without what is said, until it is seen. Who only glances away misses nothing. */
const REST_MS = 5000

type Listener = () => void
/** `from`: as it was before. `isOver`: they want something else by now, and what is read for it is not shown. */
type Going = {
  seq: number
  from: number | undefined
  takeBack: () => void
  /** Whether it is here now. */
  done: (isHere: boolean) => void
  isOver?: true
}
type Opened = {
  view: SessionView
  listeners: Set<Listener>
  /** Entries on their way into the view. */
  entries: SessionEvent[]
  /** Its end is more than a view away from the reader. */
  outOfSight: boolean
  /** The node answered `session/open` on this connection: before that, entries only wait. */
  ready: boolean
  /** It is being read before anyone looks at it. */
  ahead: boolean
  /** It was read ahead, and nobody has looked at it since: a finger that scrolls a list presses its rows too. */
  pressed: boolean
  /** It was still read when it was pressed, and nobody has looked at it since: it keeps its place among those left. */
  pressedAgain: boolean
  /** Where its timeline began when that was let go: a reader who was further up finds their place again. */
  from?: number
  /** Where the reader wants to go, while that part of its log is read. */
  going?: Going
  /** How many items are too many: more than what the node has just given, when nothing can be left out of that. */
  most: number
  /** Where the last part began that the node gave. What was read before it is not kept, unless it has changed since. */
  base?: Timeline["earlier"]
  /** So many times the reader is on their way to the end, as with a prompt. */
  goingToEnd: number
  /** Its log was cut, and is being read again. */
  cutting?: Promise<void> | undefined
  /** The end is being read for them. */
  end?: Promise<void> | undefined
  /** The rows that the reader needs by now, from the list that asked last for more of them. */
  around?: Around | undefined
  /** The reader wants what is before the timeline, and it is not here yet. Or what was left out after it. */
  wantsEarlier: boolean
  wantsLater: boolean
  /** Where the parts begin that the node gave, the last one first: its timeline may begin there again. */
  starts: Earlier[]
  /** What entries were about that is nowhere in the log: it is not read again for these. */
  strangers: Set<string>
  /** This browser is asked what it kept of it, which it is once, and the node waits a moment for that. */
  recalled?: Promise<void> | "done"
  /** How often it was opened or left: while the browser is asked, only the last one goes on. */
  times: number
}

/** The entry of the log that it begins with. */
const startOf = ({ earlier }: Timeline): number => earlier?.seq ?? 1

/** Something before `base` is another now, such as a plan or what a person did by hand: the last part does not say so. */
const changesBefore = (base: Timeline["earlier"], { items }: Timeline, now: Timeline): boolean =>
  base !== undefined && items.some((item, i) => item.seq < base.seq && item !== now.items[i])

/** Without what was read before `base`, and without what a subagent did since then whose call is there. */
function lastPart(timeline: Timeline, base: Timeline["earlier"]): Timeline {
  if (!base || startOf(timeline) >= base.seq) return timeline
  const ids = new Set<string>()
  const items = timeline.items.filter(({ id, seq, parent }) => {
    const stays = seq >= base.seq && (parent === undefined || ids.has(parent))
    if (stays) ids.add(id)
    return stays
  })
  return { ...timeline, earlier: base, items }
}

/**
 * How long the node waits for what this browser kept. Safari has let a page wait for its storage for good, and the node
 * knows it all, too. In steps: a page that is itself busy for that long finds the answer there after one of them.
 */
async function patience(): Promise<void> {
  for (let i = 0; i < 6; i++) await new Promise((resolve) => setTimeout(resolve, 50))
}

/** It is read again: without its beginning, or with its end. What a reader sees who is further up stays. */
const isToRead = (sessionId: string, { view: { timeline }, most }: Opened): boolean =>
  (timeline.items.length > most || timeline.cut !== undefined) && !isFurtherUp(sessionId)

const staysUp = (sessionId: string, { goingToEnd }: Opened): boolean => goingToEnd === 0 && isFurtherUp(sessionId)

/** What stays of these items for a reader who is at one of them: where that begins, or before the first, and ends. */
function around(items: Timeline["items"], sessionId: string, opened: Opened): { from: number; to: number } | undefined {
  const rows = opened.around?.()
  const indexOf = (key: string | number | undefined) => items.findIndex(({ id }) => id === key)
  const at = indexOf(rows?.reader ?? placeOf(sessionId)?.key)
  // Where nobody knows where they are, what they see could be left out.
  if (at < 0) return undefined
  const first = indexOf(rows?.first)
  return { from: Math.min(at - AROUND, first < 0 ? at : first), to: Math.max(at + AROUND, indexOf(rows?.last) + 1) }
}

const mostOf = ({ most }: Opened): number => Math.max(MOST_AWAY, most)

/** The timeline without its end, if it is too much for a reader who is further up. */
function inBounds(sessionId: string, opened: Opened, timeline: Timeline): Timeline {
  const { items } = timeline
  const most = mostOf(opened)
  if (items.length <= most || !staysUp(sessionId, opened)) return timeline
  const end = Math.max(most, around(items, sessionId, opened)?.to ?? Infinity)
  return items.length > end ? cutAfter(timeline, end) : timeline
}

/** So many ms in which the page runs. One that the phone has stopped would find all of it over when it goes on. */
export async function awake(ms: number): Promise<false> {
  for (let left = ms; left > 0; left -= 500) await new Promise((resolve) => setTimeout(resolve, 500))
  return false
}
/** A part of a log that could not be read is asked for again after so long, and each time after twice that, up to this. */
const PART_MS = 1000
const MOST_PART_MS = 30_000

type Needs = {
  request: <M extends Method>(method: M, params: Params<M>) => Promise<Results[M]>
  /** As the connection says it: while a `hello` is heard the lists do not know it yet. */
  isOnline: () => boolean
  /** Whether the session is on the node. */
  has: (sessionId: string) => boolean
  /** Whether the node knows `session/pause`. */
  canPause: () => boolean
  /** What its tabs are now: what runs in one that is gone ends. */
  onTabs: (sessionId: string, state: SessionState) => void
}

/** What was said in the sessions of a computer that the pages show, or showed last: read, kept up to date and let go. */
export class OpenSessions {
  /** The one left last is the last. */
  #opened = new Map<string, Opened>()
  /** When it draws next: `wait` is how long that was to be. */
  #drawing?: { timer: ReturnType<typeof setTimeout>; wait: number } | undefined
  /** Nobody sees the page: when it does without what is said, or that it does. */
  #rest?: ReturnType<typeof setTimeout> | "rests" | undefined

  constructor(
    private readonly needs: Needs,
    private readonly talks?: KeptTalks,
  ) {}

  /** Reads a session that is about to be shown: on the press, so that its page has it by the click. */
  async readAhead(sessionId: string): Promise<void> {
    const opened = this.#entry(sessionId)
    if (opened.ahead || opened.listeners.size > 0) return
    opened.pressedAgain = opened.view.loaded && !opened.pressed
    if (opened.view.loaded) return
    opened.ahead = true
    opened.pressed = true
    await this.#open(sessionId, opened)
    opened.ahead = false
    if (opened.listeners.size === 0) this.#leave(sessionId, opened)
  }

  /** Its page is seen now. One that was only built on the press asks for the session too. */
  looked(sessionId: string): void {
    const opened = this.#opened.get(sessionId)
    if (opened) opened.pressed = opened.pressedAgain = false
  }

  /** Follows a session while someone looks at it. What it has read stays for a while, for the next time. */
  subscribe(sessionId: string, listener: Listener): () => void {
    const opened = this.#entry(sessionId)
    // The one who comes says where they are.
    if (opened.listeners.size === 0) opened.outOfSight = false
    opened.listeners.add(listener)
    if (opened.listeners.size === 1 && !opened.ahead) void this.#open(sessionId, opened)
    return () => {
      opened.listeners.delete(listener)
      // While it is read ahead it is not opened again for the next listener. Whoever reads it leaves it, if none came.
      if (opened.listeners.size === 0 && !opened.ahead) this.#leave(sessionId, opened)
    }
  }
  view = (sessionId: string): SessionView => this.#opened.get(sessionId)?.view ?? notLoaded

  /**
   * Asks for a part of a session's log until the node can read it: the list says only once that its reader is near.
   * Nothing comes when the session was left or opened again meanwhile, as opening it asks for the part, too.
   */
  async #part<M extends "session/earlier" | "session/later">(method: M, params: Params<M>, opened: Opened) {
    const { times } = opened
    for (let wait = PART_MS; ; wait = Math.min(2 * wait, MOST_PART_MS)) {
      try {
        return await this.needs.request(method, params)
      } catch (error) {
        if (error instanceof Disconnected) return undefined
      }
      await awake(wait)
      if (times !== opened.times || this.#opened.get(params.sessionId) !== opened) return undefined
    }
  }

  /**
   * Reads the part of a session's log that is before its timeline. Unless the reader `isClose` to the first item, it is
   * for a fling, and there may be enough for that.
   */
  async readEarlier(sessionId: string, rows?: Around, isClose = true): Promise<void> {
    const opened = this.#opened.get(sessionId)
    const start = opened?.view.timeline.earlier?.seq
    if (!opened || start === undefined || opened.wantsEarlier) return
    opened.around = rows ?? opened.around
    if (!isClose && (around(opened.view.timeline.items, sessionId, opened)?.from ?? -1) >= 0) return
    opened.wantsEarlier = true
    /** The end alone does not fill the page, as where the agent did much and said little. */
    const isShort = !isFurtherUp(sessionId)
    const part = await this.#part("session/earlier", { sessionId, before: start }, opened)
    if (!part) return
    opened.wantsEarlier = false
    const { view } = opened
    // It may have been read again meanwhile, and begin elsewhere.
    if (view.timeline.earlier?.seq !== start) return
    opened.starts.push(view.timeline.earlier!)
    const timeline = precede(view.timeline, part)
    opened.view = { ...view, timeline: inBounds(sessionId, opened, timeline) }
    // Or it would be read again without that, and then ask for it again.
    if (isShort && !isFurtherUp(sessionId)) opened.most = Math.max(opened.most, 2 * timeline.items.length)
    this.#drawNow()
  }

  /** Reads the part of a session's log that was left out after its timeline. */
  async readLater(sessionId: string, rows?: Around): Promise<void> {
    const opened = this.#opened.get(sessionId)
    const from = opened?.view.timeline.later
    if (!opened || from === undefined || opened.wantsLater) return
    opened.wantsLater = true
    opened.around = rows ?? opened.around
    const part = await this.#part("session/later", { sessionId, from }, opened)
    // Its log is read again just now, and this part may know more than what is here. It is asked for after that.
    if (!part || !opened.ready) return
    opened.wantsLater = false
    // What came until then may be in it, and be about what is in it.
    this.#drawNow()
    const { view } = opened
    // More was left out meanwhile.
    if (view.timeline.later !== from) return void this.readLater(sessionId)
    // It is about something that was let go before the timeline.
    const older = goesBack({ ...view.timeline, cut: undefined }, part.events, opened.strangers)
    if (older !== undefined) return await this.#open(sessionId, opened, true, older)
    let timeline = follow(view.timeline, part)
    const { items } = timeline
    const { later } = part
    if (later) opened.starts = [later, ...opened.starts.filter(({ seq }) => seq < later.seq)]
    // What is far above them goes, or it would be all of it in the end.
    const first = items.length > mostOf(opened) ? items[around(items, sessionId, opened)?.from ?? -1] : undefined
    const start = first && opened.starts.find(({ seq }) => seq <= first.seq)
    if (start && start.seq > startOf(timeline)) {
      timeline = lastPart(timeline, start)
      opened.starts = opened.starts.filter(({ seq }) => seq > start.seq)
    }
    // What this part changed before that is not in the last part of the log.
    delete opened.base
    // It is no news, however late the reader comes to it.
    opened.view = { ...view, timeline, history: Math.max(view.history, timeline.seq) }
    this.#drawNow()
  }

  /** Whether somebody looks at it. */
  isOpen(sessionId: string): boolean {
    return (this.#opened.get(sessionId)?.listeners.size ?? 0) > 0
  }

  /** Whether this entry is among what was read of its log. */
  hasEntry(sessionId: string, seq: number): boolean {
    const { timeline } = this.view(sessionId)
    return timeline.seq > 0 && startOf(timeline) <= seq && seq < (timeline.later ?? Infinity)
  }

  /**
   * Has a session begin with a part that has this entry, for a reader who goes there: now, or when its page asks for it.
   * False: they wanted something else before it was here. When the connection goes, the next one brings it.
   */
  async readAt(sessionId: string, seq: number): Promise<boolean> {
    this.stay(sessionId)
    const isOpen = this.isOpen(sessionId)
    const isHere = this.hasEntry(sessionId, seq)
    if (isHere && isOpen) return true
    const takeBack = openAt(sessionId, seq)
    if (isHere) return true
    const opened = this.#entry(sessionId)
    // The rows that were there last are of another place.
    delete opened.around
    if (!isOpen) {
      this.#drop(opened)
      opened.ready = false
      opened.from = seq
      return true
    }
    const { promise, resolve: done } = Promise.withResolvers<boolean>()
    opened.going = { seq, from: opened.from, takeBack, done }
    opened.from = seq
    void this.#open(sessionId, opened, true)
    return promise
  }

  /** The reader does something else than wait for where they wanted to go: what they see stays. */
  stay(sessionId: string): void {
    const opened = this.#opened.get(sessionId)
    const going = opened?.going
    if (!going) return
    going.isOver = true
    going.takeBack()
    going.done(false)
    delete opened.going
    if (going.from === undefined) delete opened.from
    else opened.from = going.from
    const { times } = opened
    // What came meanwhile is asked for, unless they are on their way to another part.
    queueMicrotask(() => {
      if (times === opened.times && this.isOpen(sessionId)) void this.#open(sessionId, opened)
    })
  }

  /** The reader sees the end or is about to, or not any more. */
  seesEnd(sessionId: string, sees: boolean): void {
    const opened = this.#opened.get(sessionId)
    if (!opened) return
    opened.outOfSight = !sees
    if (sees) this.#drawNow()
  }

  /** The reader goes to the end: what was left out of it is read first. */
  async toEnd(sessionId: string): Promise<void> {
    this.stay(sessionId)
    const opened = this.#opened.get(sessionId)
    if (!opened?.view.timeline.cut) return
    opened.goingToEnd++
    // A key that is held down asks for it again and again.
    opened.end ??= this.#open(sessionId, opened, true).finally(() => delete opened.end)
    await opened.end
    opened.goingToEnd--
  }

  /** The reader is at the end: what was left out of it is read. */
  readEnd(sessionId: string): void {
    if (this.#opened.get(sessionId)?.view.timeline.cut) this.#drawNow()
  }

  /** Reads a session that nobody looks at yet. */
  read(sessionId: string): Promise<void> {
    return this.#open(sessionId, this.#entry(sessionId))
  }

  /** Sends what the person wrote, after the end of the session was read where that was left out: it is shown there. */
  async atEnd(sessionId: string, send: () => Promise<unknown>): Promise<void> {
    const opened = this.#entry(sessionId)
    opened.goingToEnd++
    const end = this.toEnd(sessionId)
    try {
      await send()
    } finally {
      await end
      opened.goingToEnd--
    }
  }

  /**
   * Shows what the person sends before the node has it: in the talk, or with what waits while the agent works. Returns
   * what takes it away again, for one that did not arrive.
   */
  expect(sessionId: string, id: string, prompt: PromptContent[]): () => void {
    const opened = this.#opened.get(sessionId)
    if (!opened?.view.loaded) return () => {}
    const { view } = opened
    const { timeline, coming, state } = view
    const one = { id, content: blocksOf(prompt) }
    const waits = timeline.running || coming.length + state.queue.length > 0 || (state.goesOnAt ?? null) !== null
    opened.view = waits
      ? { ...view, state: { ...state, queue: [...state.queue, one] } }
      : { ...view, coming: [{ ...one, at: Date.now() }] }
    for (const listener of opened.listeners) listener()
    return () => {
      opened.view = without(opened.view, (other) => other === id)
      for (const listener of opened.listeners) listener()
    }
  }

  /** Shows an answer of the person's before the log has it. Returns what has it wait again, for one that failed. */
  answer(sessionId: string, requestId: string, answer: Answer): () => void {
    const opened = this.#opened.get(sessionId)
    if (!opened) return () => {}
    const show = (timeline: Timeline) => {
      const before = opened.view.timeline
      if (changesBefore(opened.base, before, timeline)) delete opened.base
      opened.view = { ...opened.view, timeline }
      for (const listener of opened.listeners) listener()
    }
    const { items: before } = opened.view.timeline
    const now = withAnswer(opened.view.timeline, requestId, answer)
    const at = now.items.findIndex((item, i) => item !== before[i])
    if (at < 0) return () => {}
    show(now)
    const [was, early] = [before[at]!, now.items[at]!]
    return () => {
      const { timeline } = opened.view
      // Not when more is known of it by now, as that it was answered on another device.
      if (timeline.items.includes(early))
        show({ ...timeline, items: timeline.items.map((item) => (item === early ? was : item)) })
    }
  }

  /** What the person did to its tabs, before the node knows. */
  changeTabs(sessionId: string, change: (tabs: BenchTab[]) => BenchTab[]): void {
    const opened = this.#opened.get(sessionId)
    if (!opened) return
    const { state } = opened.view
    const bench = { ...state.bench, tabs: change(state.bench.tabs) }
    opened.view = { ...opened.view, state: { ...state, bench } }
    this.#drawNow()
  }

  /** There is a new connection, on which the node follows none of them yet. */
  online(): void {
    for (const [id, opened] of this.#opened) if (opened.listeners.size > 0) void this.#open(id, opened)
  }

  /** Nobody says now what is new in them. */
  offline(): void {
    for (const opened of this.#opened.values()) this.#showKept(opened)
  }

  hearState(sessionId: string, state: Partial<SessionState>): void {
    const opened = this.#opened.get(sessionId)
    if (!opened?.ready) return
    opened.view = { ...opened.view, state: { ...opened.view.state, ...state } }
    // The agent was at work after all, so it waits there.
    if (state.queue) opened.view = without(opened.view, (id) => state.queue!.some((one) => one.id === id), false)
    this.#draw()
    this.needs.onTabs(sessionId, opened.view.state)
  }

  hearLog(sessionId: string, entries: SessionEvent[]): void {
    const opened = this.#opened.get(sessionId)
    opened?.entries.push(...entries)
    // The words have just left the composer, and rise from there.
    if (entries.some(({ type }) => type === "prompt")) return this.#drawNow()
    // A question is told at once, and the end of the turn.
    const canWait = (opened?.outOfSight || isHidden()) && entries.every(({ type }) => type === "update")
    this.#draw(canWait ? UNSEEN_MS : 0)
  }

  /** Its log is gone from this entry on: it is read again. */
  hearCut(sessionId: string, seq: number): void {
    const opened = this.#opened.get(sessionId)
    if (!opened) return
    opened.view = { ...opened.view, history: Math.min(opened.view.history, seq - 1) }
    delete opened.base
    delete opened.from
    opened.going?.done(false)
    delete opened.going
    opened.cutting = this.#open(sessionId, opened, true)
  }

  /** Done when it was read again after that. */
  async afterCut(sessionId: string): Promise<void> {
    await this.#opened.get(sessionId)?.cutting
  }

  /** It was removed. */
  forget(sessionId: string): void {
    this.#opened.delete(sessionId)
  }

  /** Nothing of its computer goes on. */
  end(): void {
    for (const sessionId of this.#opened.keys()) this.needs.onTabs(sessionId, EMPTY_STATE)
    this.#opened.clear()
  }

  #entry(sessionId: string): Opened {
    const opened = this.#opened.get(sessionId) ?? {
      view: notLoaded,
      listeners: new Set(),
      entries: [],
      outOfSight: false,
      ready: false,
      ahead: false,
      pressed: false,
      pressedAgain: false,
      most: MOST_ITEMS,
      goingToEnd: 0,
      wantsEarlier: false,
      wantsLater: false,
      starts: [],
      strangers: new Set(),
      times: 0,
    }
    this.#opened.set(sessionId, opened)
    return opened
  }

  /** Takes what this browser has of a session. It is shown when the node has said what is new, or while it cannot. */
  async #recall(sessionId: string, opened: Opened, talks: KeptTalks): Promise<void> {
    const kept = await talks.of(sessionId)
    // The node was faster.
    if (!kept || opened.view.loaded || opened.view.timeline.seq > 0) return
    const { timeline } = kept
    // Of one that was let go the state is still here, and newer.
    const state = opened.view.state === EMPTY_STATE ? kept.state : opened.view.state
    opened.base = timeline.earlier
    opened.view = { ...opened.view, timeline, state, loaded: false, readable: false, history: timeline.seq }
    if (!this.needs.isOnline()) this.#showKept(opened)
  }

  #showKept(opened: Opened): void {
    if (opened.view.readable || opened.view.timeline.seq === 0) return
    opened.view = { ...opened.view, readable: true }
    for (const listener of opened.listeners) listener()
  }

  /** The page is hidden. After a while it hears no more of what is said, which would have a radio up for nobody. */
  rest(): void {
    this.#rest ??= setTimeout(() => {
      this.#rest = "rests"
      for (const [sessionId, opened] of this.#opened) if (opened.ready) this.#pause(sessionId)
    }, REST_MS)
  }

  #pause(sessionId: string): void {
    if (this.needs.canPause()) this.needs.request("session/pause", { sessionId }).catch(() => {})
  }

  /** The page is shown again: what waited is drawn before anybody could miss it, and what it did without is read. */
  seen(): void {
    const rested = this.#rest === "rests"
    if (!rested) clearTimeout(this.#rest)
    this.#rest = undefined
    if (rested && this.needs.canPause()) this.online()
    if (!this.#drawing) return
    clearTimeout(this.#drawing.timer)
    this.#drawing = undefined
    this.#drawNow()
  }

  /** Has this browser keep the sessions on the page: a phone closes the pages that nobody looks at. */
  keep(): void {
    for (const [sessionId, opened] of this.#opened) if (opened.listeners.size > 0) this.#keep(sessionId, opened)
  }

  #keep(sessionId: string, opened: Opened): void {
    const { state, loaded } = opened.view
    if (opened.view.timeline.cut) return
    const timeline = lastPart(opened.view.timeline, opened.base)
    if (!loaded || timeline.items.length === 0 || timeline.items.length > opened.most) return
    // One that was removed while there was no connection is not in the list any more.
    if (!this.needs.has(sessionId)) return
    // What goes on in it is another thing by then.
    const { config, commands, usage } = state
    void this.talks?.keep(sessionId, { timeline, state: { ...EMPTY_STATE, starting: false, config, commands, usage } })
  }

  #leave(sessionId: string, opened: Opened): void {
    opened.ready = false
    // The list goes, and would be kept by this with all its rows. The next one begins where it was.
    const rows = opened.around?.()
    opened.around = rows && (() => rows)
    opened.times++
    // It is not there any more when it was removed, or its computer: then nothing of it is kept.
    if (this.#opened.get(sessionId) === opened) {
      this.#keep(sessionId, opened)
      if (!opened.pressedAgain) {
        this.#opened.delete(sessionId)
        this.#opened.set(sessionId, opened)
      }
    }
    this.needs.request("session/leave", { sessionId }).catch(() => {})
    // The page that comes in its place takes its session after this one was left, and may need one that is read.
    setTimeout(() => this.#letGo())
  }

  /** Lets go of what was said in the sessions left longest ago. Their state is small, and shows at once next time. */
  #letGo(): void {
    // It could not be read again now.
    if (!this.needs.isOnline()) return
    const unseen = [...this.#opened].filter(
      ([, { view, listeners, ahead }]) => view.timeline.seq > 0 && listeners.size === 0 && !ahead,
    )
    // The click for the one pressed last may still come.
    const pressed = unseen.filter(([, opened]) => opened.pressed).slice(0, -1)
    const left = unseen.filter(([, opened]) => !opened.pressed)
    // Of those that would be read again anyway only the one left last stays.
    const long = left.slice(0, -1).filter(([sessionId, opened]) => isToRead(sessionId, opened))
    let items = 0
    const tooMuch = left.toReversed().filter(([, { view }]) => (items += view.timeline.items.length) > MOST_AWAY)
    for (const [, opened] of new Set([...pressed, ...left.slice(0, -KEPT), ...long, ...tooMuch])) {
      this.#drop(opened)
      // Nor does it take what is still on its way: that would be a log without its beginning.
      opened.ready = false
    }
  }

  #drop(opened: Opened): void {
    opened.from = startOf(opened.view.timeline)
    opened.view = { ...notLoaded, state: opened.view.state }
    delete opened.recalled
  }

  /**
   * Reads what is new of a session, or with `anew` the last part of it, whatever is here. `older`: what it is read again
   * for, as that is from before what is here.
   */
  async #open(sessionId: string, opened: Opened, anew = false, older?: string): Promise<void> {
    const time = ++opened.times
    if (this.talks && opened.recalled !== "done") {
      await Promise.race([(opened.recalled ??= this.#recall(sessionId, opened, this.talks)), patience()])
      if (time !== opened.times) return
      opened.recalled = "done"
    }
    if (!this.needs.isOnline()) return
    opened.ready = false
    opened.entries = []
    const { view, going } = opened
    // What a reader sees who is further up stays.
    const starts = [opened.from ?? [], view.timeline.seq > 0 ? startOf(view.timeline) : []].flat()
    const from = staysUp(sessionId, opened) && starts.length > 0 ? Math.min(...starts) : undefined
    // The answer goes on from here, also when this was let go meanwhile.
    const isWhole = !anew && !isToRead(sessionId, opened) && (from === undefined || from >= startOf(view.timeline))
    const before = isWhole ? view.timeline : emptyTimeline
    try {
      const { state, ...part } = await this.needs.request("session/open", {
        sessionId,
        after: before.seq,
        at: before.at,
        from,
      })
      if (going?.isOver) return
      const { events, earlier } = part
      // It also begins anew when the log is shorter than what is here: it was put back to a day before.
      const isNew = before.seq === 0 || earlier !== undefined || (events[0]?.seq ?? Infinity) <= before.seq
      const now = opened.view.timeline
      // What was read of its beginning meanwhile is in front of it.
      const known = now.seq === before.seq ? now : before
      // The reader went up meanwhile, to what this answer does not have.
      const begins = isNew ? (earlier?.seq ?? 1) : startOf(known)
      const wentUp = now.seq > 0 && startOf(now) < begins && staysUp(sessionId, opened)
      const olderStill = isNew ? undefined : goesBack(before, events, opened.strangers)
      if (wentUp || olderStill !== undefined) {
        const last = events.at(-1)
        // What was said while nobody could hear it is history, also when it is read once more.
        if (!isNew && last) opened.view = { ...opened.view, history: last.until ?? last.seq }
        // It was left meanwhile: the next one who looks asks again.
        if (opened.listeners.size > 0 || opened.ahead) await this.#open(sessionId, opened, !isNew, olderStill ?? older)
        return
      }
      const all = isNew ? partOf(part) : extend(known, events)
      const timeline = inBounds(sessionId, opened, all)
      if (isNew) {
        if (older !== undefined && !isIn(all.items, older)) opened.strangers.add(older)
        opened.base = timeline.earlier
        opened.starts = []
      } else if (changesBefore(opened.base, known, timeline)) delete opened.base
      // What was left out until now is history.
      const history = anew && !view.timeline.cut ? view.history : timeline.seq
      const { coming } = opened.view
      const isHere = (id: string) => isIn(all.items, id) || state.queue.some((one) => one.id === id)
      opened.view = without({ timeline, coming, state, loaded: true, readable: true, history }, isHere, false)
      // Or the reader has set out for another part since this was asked for.
      if (opened.going === going) {
        delete opened.from
        delete opened.going
        going?.done(this.hasEntry(sessionId, going.seq))
      }
      if (isNew && from === undefined) opened.most = Math.max(MOST_ITEMS, 2 * timeline.items.length)
      opened.ready = true
      if (this.#rest === "rests") this.#pause(sessionId)
      // Someone waits for it.
      this.#drawNow()
      this.needs.onTabs(sessionId, state)
      if (opened.wantsEarlier) {
        opened.wantsEarlier = false
        void this.readEarlier(sessionId)
      }
      if (opened.wantsLater) {
        opened.wantsLater = false
        void this.readLater(sessionId)
      }
      // It was left before the answer came.
      if (opened.listeners.size === 0) setTimeout(() => this.#letGo())
    } catch {
      // The connection went, and the next one opens it again; or there is no such session, which the list tells.
    }
  }

  /** Together with what else came at the same time. The node has waited for the words an agent says: see its LiveLog. */
  #draw(wait = 0): void {
    if (this.#drawing && this.#drawing.wait <= wait) return
    clearTimeout(this.#drawing?.timer)
    const timer = setTimeout(() => {
      this.#drawing = undefined
      this.#drawNow()
    }, wait)
    this.#drawing = { timer, wait }
  }

  #drawNow(): void {
    for (const [sessionId, opened] of this.#opened) {
      if (!opened.ready) continue
      const { view, entries } = opened
      opened.entries = []
      const older = goesBack(view.timeline, entries, opened.strangers)
      if (older !== undefined) {
        void this.#open(sessionId, opened, true, older)
        continue
      }
      if (entries.length > 0) {
        const timeline = inBounds(sessionId, opened, extend(view.timeline, entries))
        if (changesBefore(opened.base, view.timeline, timeline)) delete opened.base
        const here = promptsIn(entries)
        opened.view = without({ ...view, timeline }, (id) => here.has(id))
      }
      for (const listener of opened.listeners) listener()
      if (opened.listeners.size > 0 && isToRead(sessionId, opened)) void this.#open(sessionId, opened, true)
    }
  }
}
