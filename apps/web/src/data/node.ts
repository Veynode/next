import {
  type Around,
  cutAfter,
  emptyTimeline,
  extend,
  follow,
  goesBack,
  isIn,
  partOf,
  precede,
  type Timeline,
} from "@veynode/chat/log"
import {
  type Agent,
  type AgentInfo,
  type Appearance,
  type BenchTab,
  type Computer,
  type ComputerUse,
  type Config,
  defaultConfig,
  type Earlier,
  type FolderIcons,
  type GlobalTabs,
  type McpServerInfo,
  type Method,
  type Notice,
  type Params,
  type PromptContent,
  type Results,
  type ScheduledTask,
  type Session,
  type SessionEvent,
  type SessionState,
  type Update,
  type WebEngines,
} from "@veynode/protocol"
import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react"

import { AppStore } from "./apps"
import { DesktopStore } from "./desktop"
import { HOSTED } from "./hosted"
import type { KeptChats } from "./kept-chats"
import type { AppStorage } from "./app-storage"
import { type KeptTalks, talksOf } from "./kept-talks"
import { Disconnected, isHidden, Link, type LinkSocket, type LinkStatus, type NodeEvent, PageSocket } from "./link"
import { judgeKey, linkAddress } from "./link-key"
import { isOwnHost, Nodes, OWN, type Place } from "./nodes"
import { Parts } from "./parts"
import { isFurtherUp, placeOf } from "./reading"
import { TerminalStore } from "./terminals"
import { unsent } from "./unsent"
import { WebStore } from "./web"

/** What can be taken away, and brought back for a moment. */
export type Leaving = "session" | "server" | "agent"

/**
 * How far a connection is that went. `lapse`: a moment ago, and most are back before anybody has to hear of it.
 * `reconnecting`: it takes longer. `away`: so long that it may not come back by itself soon. `off`: its computer is known
 * not to be there. `there`: none went, also while the first one is still made.
 */
export type Reach = "there" | "lapse" | "reconnecting" | "away" | "off"
const LAPSE_MS = 1500
const PATIENCE_MS = 20_000

/** What the node says of itself, for the lists. */
export type NodeView = {
  status: LinkStatus
  reach: Reach
  /** The version it speaks. 0 until it said so. */
  protocol: number
  /** It was there, and its last hello was in a version that this page speaks with. It stays so while it is away. */
  understood: boolean
  agents: Agent[]
  /** Those whose chats are still there. */
  removedAgents: Agent[]
  /** By agent: the page on which the person signs in to it, while they do. */
  signInPages: Record<string, string>
  /** The newest first, without `sides`. */
  sessions: Session[]
  /** Those that are in no list: the side chats, and the runs of scheduled tasks. */
  sides: Session[]
  folderIcons: FolderIcons
  servers: McpServerInfo[]
  config: Config
  /** The session whose agent uses that computer's apps now. */
  computerUse: ComputerUse | null
  /** What the system of its computer calls it. Empty until it said so. For a person it is the name of its `Place`. */
  name: string
  /** Undefined until it said so. */
  hasDesktop: boolean | undefined
  /** Not where the system has nothing for it, nor where Veynode is too old to have the setting. */
  canPreventSleep: boolean
  /** The others of the person's account, told only to its own pages. */
  computers: Computer[]
  /** What can show web pages there. Undefined until it said so. */
  webEngines: WebEngines | undefined
  /** Its version, and a newer one. Undefined: it cannot update itself, as in development and before 0.2.0-beta.12. */
  update: Update | undefined
  /** What agents do there at set times. Undefined until it said so. */
  scheduled: ScheduledTask[] | undefined
  /** Undefined until it said so. */
  global: GlobalTabs | undefined
}

/** One session, for its page. */
export type SessionView = {
  timeline: Timeline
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
/** Of one that the node did not start. */
const REFUSED_STATE: SessionState = { ...EMPTY_STATE, starting: false }
const nothingYet: NodeView = {
  status: "connecting",
  reach: "there",
  protocol: 0,
  understood: false,
  agents: [],
  removedAgents: [],
  signInPages: {},
  sessions: [],
  sides: [],
  folderIcons: {},
  servers: [],
  config: defaultConfig,
  computerUse: null,
  name: "",
  hasDesktop: undefined,
  canPreventSleep: false,
  computers: [],
  webEngines: undefined,
  update: undefined,
  scheduled: undefined,
  global: undefined,
}
/** What a browser keeps of its own may be from an older version, without every setting. Then the usual one holds. */
const wholeConfig = (config: Config): Config => ({
  ...defaultConfig,
  ...config,
  web: { ...defaultConfig.web, ...config.web },
})
const notLoaded: SessionView = {
  timeline: emptyTimeline,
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
const UNSEEN_MS = 3000

type Listener = () => void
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
  /** How many items are too many: more than what the node has just given, when nothing can be left out of that. */
  most: number
  /** Where the last part began that the node gave. What was read before it is not kept, unless it has changed since. */
  base?: Timeline["earlier"]
  /** So many times the reader is on their way to the end, as with a prompt. */
  goingToEnd: number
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

/** How long a prompt waits for a new connection, before the person has its words back. */
const AWAY_MS = 10_000
/** One that is what the connection breaks at would come again and again. */
const MOST_TRIES = 3
/** So many ms in which the page runs. One that the phone has stopped would find all of it over when it goes on. */
async function awake(ms: number): Promise<false> {
  for (let left = ms; left > 0; left -= 500) await new Promise((resolve) => setTimeout(resolve, 500))
  return false
}
/** A part of a log that could not be read is asked for again after so long, and each time after twice that, up to this. */
const PART_MS = 1000
const MOST_PART_MS = 30_000
/** `randomUUID` is only there over HTTPS. */
const madeId = () => crypto.getRandomValues(new Uint32Array(4)).join("-")

/** A session that waits for its first prompt. */
type Draft = { agent: string; cwd: string | undefined; id: Promise<string> }

/** Everything the page knows of a computer's node, kept up to date by what the node sends. */
export class NodeStore {
  readonly apps: AppStore
  readonly terminals = new TerminalStore(
    (method, params) => this.request(method, params),
    (channel, payload) => this.#link.send(channel, payload),
  )
  readonly desktop = new DesktopStore(
    (method, params) => this.request(method, params),
    (channel, payload) => this.#link.send(channel, payload),
  )
  readonly web = new WebStore(
    (method, params) => this.request(method, params),
    (channel, payload) => this.#link.send(channel, payload),
  )
  /** Hears what `notices/set` asked for on this connection. */
  onNotice: (notice: Notice) => void = () => {}
  /** An agent changes how this page looks, for the person. */
  onAppearance: (appearance: Appearance) => void = () => {}
  readonly parts = new Parts((method, params) => this.request(method, params))
  /** What the node said last, and what the page shows of it: all but what is leaving. */
  #known = nothingYet
  #view = nothingYet
  /** What the person took away and can still bring back, each with what tells the node. */
  #leaving = new Map<string, () => Promise<void>>()
  /** What goes on with the next connection. */
  #waiting: (() => void)[] = []
  #isOver = false
  readonly #unqueuing = new Set<string>()
  #listeners = new Set<Listener>()
  /** The one left last is the last. */
  #opened = new Map<string, Opened>()
  #link: Link
  #started = false
  /** Until more is said of a connection that went. */
  #patience: ReturnType<typeof setTimeout> | undefined
  #draft: Draft | undefined
  /** What the person set for the next session, by agent: it holds when they choose another folder. */
  #chosen = new Map<string, Params<"session/create">["config"]>()
  /** When it draws next: `wait` is how long that was to be. */
  #drawing?: { timer: ReturnType<typeof setTimeout>; wait: number } | undefined

  /**
   * `kept`: its chats as they were when it was last connected, until it says what there is now. `talks`: what was said in
   * some of them. `storage`: what its Apps keep in this browser.
   */
  constructor(
    connect: () => LinkSocket,
    kept?: KeptChats,
    private readonly talks?: KeptTalks,
    storage?: () => Promise<AppStorage>,
  ) {
    this.apps = new AppStore(
      (method, params) => this.request(method, params),
      (sessionId) => this.#agentOf(sessionId) !== undefined,
      storage,
    )
    if (kept) this.#known = this.#view = { ...nothingYet, ...kept }
    this.#link = new Link(connect, {
      status: () => {
        const before = this.#known.status
        this.#show({ status: this.#link.status })
        this.#follow(before)
        if (this.#link.status === "locked") judgeKey(false)
        // Nobody says now what is new in them.
        if (this.#link.status !== "online") for (const opened of this.#opened.values()) this.#showKept(opened)
      },
      event: (event) => this.#hear(event),
      channel: (channel, payload) => {
        this.terminals.hear(channel, payload)
        this.desktop.hear(channel, payload)
        this.web.hear(channel, payload)
        this.parts.hear(channel, payload)
      },
    })
  }

  /** Connects when the first page wants to know, so never while a page is built. */
  subscribe = (listener: Listener): (() => void) => {
    this.#start()
    this.#listeners.add(listener)
    return () => this.#listeners.delete(listener)
  }
  view = (): NodeView => this.#view

  /** Whether the session is on this node, also one that is being taken away, or what the tabs in Global are of. */
  has(sessionId: string): boolean {
    const { sessions, sides, global } = this.#known
    return global?.session.id === sessionId || [sessions, sides].some((all) => all.some(({ id }) => id === sessionId))
  }

  #agentOf(sessionId: string): string | undefined {
    const { sessions, sides } = this.#known
    return [...sessions, ...sides].find(({ id }) => id === sessionId)?.agent
  }

  /** Has its computer change to the newest version, or answers with the chats that this would break into. */
  async update(anyway: boolean): Promise<Results["update/now"]> {
    // Up to 0.2.0-beta.17 a computer knows of none before it has looked.
    if (this.#known.update?.next === undefined)
      await this.request("update/check", {}).catch((error: Error) => {
        throw error instanceof Disconnected
          ? error
          : new Error(`That computer could not ask for a newer version: ${error.message}`)
      })
    // Only now it says that it cannot, and how the person does it.
    if (this.#known.update?.byHand) return []
    return await this.request("update/now", { anyway })
  }

  /** Connects now, if it waits to try again. `isAsked`: the person wants it, and sees at once that it is tried. */
  hurry(isAsked = false): void {
    if (!this.#started) return
    if (this.#link.status === "offline") this.#wait(isAsked ? "reconnecting" : "lapse")
    this.#link.hurry()
  }

  /** The link has another status. While it tries again and again, that is still the same wait. */
  #follow(before: LinkStatus): void {
    const { status, away } = this.#link
    if (status !== "offline") {
      clearTimeout(this.#patience)
      this.#show({ reach: status === "outdated" || status === "locked" ? "away" : "there" })
      // Of another version it was there all the same, until now: it may only be on its way to a newer one.
    } else if (away || this.#known.reach === "there" || before === "outdated") this.#wait("lapse")
  }

  #wait(reach: "lapse" | "reconnecting"): void {
    clearTimeout(this.#patience)
    if (this.#link.away || this.#isOver) return this.#show({ reach: "off" })
    this.#show({ reach })
    const goOn = () => (reach === "lapse" ? this.#wait("reconnecting") : this.#show({ reach: "away" }))
    this.#patience = setTimeout(goOn, reach === "lapse" ? LAPSE_MS : PATIENCE_MS)
  }

  /** Whether its computer can be reached, as far as anyone knows: without that it is not tried, and with it at once. */
  expect(isThere: boolean): void {
    this.#link.away = !isThere
    if (isThere) this.hurry()
    else if (this.#link.status === "offline") this.#wait("lapse")
  }

  /** Its computer is not known any more: nothing of it goes on. */
  end(): void {
    this.#isOver = true
    this.#link.stop()
    for (const sessionId of this.#opened.keys()) this.#keepTabs(sessionId, EMPTY_STATE)
    this.#opened.clear()
    if (this.#known.global) this.#keepTabs(this.#known.global.session.id, EMPTY_STATE)
  }

  /** The session the next first prompt goes to, the same one until then. Its agent is already starting. */
  draft(agent: string, cwd: string | undefined): Promise<string> {
    if (this.#draft?.agent === agent && this.#draft.cwd === cwd) return this.#draft.id
    const config = this.#chosen.get(agent) ?? {}
    const id = this.request("session/create", { agent, cwd, config }).then((session) => session.id)
    const draft = { agent, cwd, id }
    this.#draft = draft
    id.catch(() => {
      if (this.#draft === draft) this.#draft = undefined
    })
    return id
  }

  async configureDraft(agent: string, cwd: string | undefined, configId: string, value: string | boolean) {
    // In the order they were chosen: what one can be may depend on another.
    const { [configId]: _, ...others } = this.#chosen.get(agent) ?? {}
    this.#chosen.set(agent, { ...others, [configId]: value })
    await this.request("session/configure", { sessionId: await this.draft(agent, cwd), configId, value })
  }

  /** Sends the first prompt. The session is read when this is done, so its page has it from its first moment. */
  async begin(agent: string, cwd: string | undefined, prompt: PromptContent[]): Promise<string> {
    let sessionId = await this.draft(agent, cwd)
    const id = madeId()
    const send = () => this.request("session/prompt", { sessionId, prompt, id, first: true })
    await this.#surely(async (again) => {
      try {
        return await send()
      } catch (error) {
        if (!again || error instanceof Disconnected) throw error
        // It never got there, and somebody else has that session by now, or it is gone.
        sessionId = await this.draft(agent, cwd)
        return await send()
      }
    }, AWAY_MS)
    this.#draft = undefined
    this.#chosen.delete(agent)
    await this.#open(sessionId, this.#entry(sessionId))
    return sessionId
  }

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
  subscribeSession(sessionId: string, listener: Listener): () => void {
    this.#start()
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
  session = (sessionId: string): SessionView => this.#opened.get(sessionId)?.view ?? notLoaded

  /**
   * Asks for a part of a session's log until the node can read it: the list says only once that its reader is near.
   * Nothing comes when the session was left or opened again meanwhile, as opening it asks for the part, too.
   */
  async #part<M extends "session/earlier" | "session/later">(method: M, params: Params<M>, opened: Opened) {
    const { times } = opened
    for (let wait = PART_MS; ; wait = Math.min(2 * wait, MOST_PART_MS)) {
      try {
        return await this.request(method, params)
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

  /** The reader sees the end or is about to, or not any more. */
  seesEnd(sessionId: string, sees: boolean): void {
    const opened = this.#opened.get(sessionId)
    if (!opened) return
    opened.outOfSight = !sees
    if (sees) this.#drawNow()
  }

  /** The reader goes to the end: what was left out of it is read first. */
  async toEnd(sessionId: string): Promise<void> {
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

  /** Sends what the person wrote, after the end of the session was read where that was left out: it is shown there. */
  async prompt(sessionId: string, prompt: Params<"session/prompt">["prompt"]): Promise<void> {
    const opened = this.#entry(sessionId)
    opened.goingToEnd++
    const end = this.toEnd(sessionId)
    try {
      await this.#send(sessionId, prompt)
    } finally {
      await end
      opened.goingToEnd--
    }
  }

  #send(sessionId: string, prompt: PromptContent[]): Promise<null> {
    const id = madeId()
    return this.#surely(() => this.request("session/prompt", { sessionId, prompt, id }), AWAY_MS)
  }

  /** Has the node send it at that time. */
  async promptLater(sessionId: string, prompt: PromptContent[], at: number): Promise<void> {
    const id = madeId()
    await this.#surely(() => this.request("session/send_later", { sessionId, prompt, id, at }), AWAY_MS)
  }

  /** Takes a prompt that waits back. It is nowhere else then, so its answer is waited for however long it takes. */
  unqueue(sessionId: string, promptId: string): Promise<PromptContent[] | null> {
    // Who asks for it a second time meanwhile would get it twice.
    if (this.#unqueuing.has(promptId)) return Promise.resolve(null)
    this.#unqueuing.add(promptId)
    return this.#surely((again) =>
      this.request("session/unqueue", { sessionId, promptId, ...(again && { again }) }),
    ).finally(() => this.#unqueuing.delete(promptId))
  }

  /**
   * Asks for what a node does once, however often it is asked: when the connection goes before the answer, nobody knows
   * whether it arrived. Without a new one within `most` ms it fails, and so it does where there was none to begin with.
   */
  async #surely<T>(ask: (again: boolean) => Promise<T>, most?: number): Promise<T> {
    for (let tried = 1; ; tried++) {
      const wasOnline = this.#link.status === "online"
      try {
        return await ask(tried > 1)
      } catch (error) {
        if (!(error instanceof Disconnected) || !wasOnline || this.#isOver) throw error
        if (most !== undefined && tried === MOST_TRIES) throw error
        const isBack = new Promise<true>((resolve) => this.#waiting.push(() => resolve(true)))
        const isThere = most === undefined ? await isBack : await Promise.race([isBack, awake(most)])
        if (!isThere) throw error
      }
    }
  }

  request<M extends Method>(method: M, params: Params<M>): Promise<Results[M]> {
    return this.#link.request(method, params)
  }

  /** How the agents are now. One that was installed since can be chosen from here on. `quick`: only which there are. */
  async readAgents(quick = false): Promise<AgentInfo[]> {
    const found = await this.request("agent/list", { quick })
    this.#show({
      agents: found.flatMap(({ id, name, installed, inTerminal = false, icon }) =>
        installed ? [{ id, name, inTerminal, icon }] : [],
      ),
    })
    return found
  }

  /** Another sign-in begins. */
  forgetSignInPage(agent: string): void {
    const { [agent]: _, ...signInPages } = this.#known.signInPages
    this.#show({ signInPages })
  }

  /**
   * Takes a chat, a server or an agent away here at once. The node hears of it with `done`; until then `undo` brings it back.
   * Without a connection by then it stays away, and the node hears of it with the next one.
   */
  takeAway(kind: Leaving, id: string): { undo: () => void; done: () => Promise<void> } {
    const key = `${kind} ${id}`
    const back = () => {
      if (this.#leaving.delete(key)) this.#show({})
    }
    const isThere = () => {
      if (kind === "session") return this.has(id)
      const { servers, agents } = this.#known
      return kind === "server" ? servers.some(({ name }) => name === id) : agents.some((agent) => agent.id === id)
    }
    const remove = () => {
      if (kind === "session") return this.request("session/remove", { sessionId: id })
      return kind === "server" ? this.request("server/remove", { name: id }) : this.request("agent/remove", { id })
    }
    const ask = async (): Promise<void> => {
      try {
        await remove()
      } catch (error) {
        if (!(error instanceof Disconnected)) throw error
        await new Promise<void>((resolve) => this.#waiting.push(resolve))
        // The node may have done it before the connection went.
        if (isThere()) await ask()
      }
    }
    let asked: Promise<void> | undefined
    // The node's own news came first. If it could not, it is there again.
    const tell = () => (asked ??= ask().finally(back))
    this.#leaving.set(key, tell)
    this.#show({})
    return {
      undo: () => {
        if (!asked) back()
      },
      done: async () => {
        if (this.#leaving.get(key) === tell) await tell()
      },
    }
  }

  /** Does not wait any longer with what is leaving: the page closes, or a name is needed again. */
  async settle(): Promise<void> {
    // Nobody can be told now, and nobody waits for that.
    if (this.#link.status !== "online") return
    await Promise.allSettled([...this.#leaving.values()].map((tell) => tell()))
  }

  closeTabs(sessionId: string, tabIds: string[]): Promise<null> {
    this.#showTabs(sessionId, (tabs) => tabs.filter(({ id }) => !tabIds.includes(id)))
    return this.request("bench/close", { sessionId, tabIds })
  }

  moveTab(sessionId: string, tabId: string, to: number): Promise<null> {
    this.#showTabs(sessionId, (tabs) => {
      const tab = tabs.find(({ id }) => id === tabId)
      return tab ? tabs.filter((one) => one !== tab).toSpliced(to, 0, tab) : tabs
    })
    return this.request("bench/move", { sessionId, tabId, to })
  }

  /** Takes a tab to another session, where it is the last. */
  async sendTab(sessionId: string, tabId: string, to: string): Promise<string> {
    const tabs = this.tabsOf(sessionId)
    const was = tabs.findIndex(({ id }) => id === tabId)
    const tab = tabs[was]
    // There can be one Desktop in each.
    const hadOne = this.tabsOf(to).some(({ id }) => id === tabId)
    if (tab) this.#pass(tab, sessionId, to)
    try {
      return await this.request("bench/send", { sessionId, tabId, to })
    } catch (error) {
      if (tab) this.#pass(tab, to, sessionId, was)
      if (tab && hadOne) this.#showTabs(to, (tabs) => [...tabs, tab])
      throw error
    }
  }

  /** It is in the other one first, as with the node: what runs in it goes on, and does not end with its old place. */
  #pass(tab: BenchTab, from: string, to: string, at = Infinity): void {
    this.#adopt(to, [tab])
    this.#showTabs(to, (tabs) => tabs.filter(({ id }) => id !== tab.id).toSpliced(at, 0, tab))
    this.#showTabs(from, (tabs) => tabs.filter(({ id }) => id !== tab.id))
  }

  tabsOf(sessionId: string): BenchTab[] {
    const { global } = this.#known
    return global?.session.id === sessionId ? global.bench.tabs : this.session(sessionId).state.bench.tabs
  }

  /** What the person did to the tabs shows at once: one that was dropped must not jump back until the node knows. */
  #showTabs(sessionId: string, change: (tabs: BenchTab[]) => BenchTab[]): void {
    const { global } = this.#known
    if (global?.session.id === sessionId)
      this.#show({ global: { ...global, bench: { ...global.bench, tabs: change(global.bench.tabs) } } })
    const opened = this.#opened.get(sessionId)
    if (!opened) return
    const { state } = opened.view
    const bench = { ...state.bench, tabs: change(state.bench.tabs) }
    opened.view = { ...opened.view, state: { ...state, bench } }
    this.#drawNow()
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
    opened.view = { timeline, state, loaded: false, readable: false, history: timeline.seq }
    if (this.#link.status !== "online") this.#showKept(opened)
  }

  #showKept(opened: Opened): void {
    if (opened.view.readable || opened.view.timeline.seq === 0) return
    opened.view = { ...opened.view, readable: true }
    for (const listener of opened.listeners) listener()
  }

  /** The page is shown again: what waited is drawn before anybody could miss it. */
  seen(): void {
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
    if (!this.has(sessionId)) return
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
    this.request("session/leave", { sessionId }).catch(() => {})
    // The page that comes in its place takes its session after this one was left, and may need one that is read.
    setTimeout(() => this.#letGo())
  }

  /** Lets go of what was said in the sessions left longest ago. Their state is small, and shows at once next time. */
  #letGo(): void {
    // It could not be read again now.
    if (this.#link.status !== "online") return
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

  #start(): void {
    if (this.#started) return
    this.#started = true
    this.#link.start()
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
    if (this.#link.status !== "online") return
    opened.ready = false
    opened.entries = []
    const { view } = opened
    // What a reader sees who is further up stays.
    const starts = [opened.from ?? [], view.timeline.seq > 0 ? startOf(view.timeline) : []].flat()
    const from = staysUp(sessionId, opened) && starts.length > 0 ? Math.min(...starts) : undefined
    // The answer goes on from here, also when this was let go meanwhile.
    const isWhole = !anew && !isToRead(sessionId, opened) && (from === undefined || from >= startOf(view.timeline))
    const before = isWhole ? view.timeline : emptyTimeline
    try {
      const { state, ...part } = await this.request("session/open", {
        sessionId,
        after: before.seq,
        at: before.at,
        from,
      })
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
      opened.view = { timeline, state, loaded: true, readable: true, history }
      delete opened.from
      if (isNew && from === undefined) opened.most = Math.max(MOST_ITEMS, 2 * timeline.items.length)
      opened.ready = true
      // Someone waits for it.
      this.#drawNow()
      this.#keepTabs(sessionId, state)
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

  #hear(event: NodeEvent): void {
    switch (event.event) {
      case "hello":
        judgeKey(true)
        // It went with the connection it was made on.
        this.#draft = undefined
        clearTimeout(this.#patience)
        // The rest may mean something else there.
        if (this.#link.status === "outdated")
          return this.#show({ protocol: event.protocol, understood: false, name: event.name, update: event.update })
        this.#show({
          status: "online",
          reach: "there",
          protocol: event.protocol,
          understood: true,
          agents: event.agents,
          removedAgents: event.removedAgents,
          ...inLists(event.sessions),
          folderIcons: event.folderIcons,
          servers: event.servers,
          config: wholeConfig(event.config),
          computerUse: event.computerUse,
          name: event.name,
          hasDesktop: event.hasDesktop,
          canPreventSleep: event.canPreventSleep ?? false,
          computers: event.computers,
          webEngines: event.webEngines,
          update: event.update,
          scheduled: event.scheduled,
          global: event.global,
        })
        if (event.global) this.#keepBench(event.global.session.id, event.global.bench.tabs)
        for (const [id, opened] of this.#opened) if (opened.listeners.size > 0) void this.#open(id, opened)
        void this.talks?.only(event.sessions.map(({ id }) => id))
        this.terminals.online()
        for (const goOn of this.#waiting.splice(0)) goOn()
        return
      case "session": {
        const { session } = event
        const { sessions, sides } = this.#known
        return this.#show(inLists([session, ...[...sessions, ...sides].filter(({ id }) => id !== session.id)]))
      }
      case "session_removed": {
        const { sessionId } = event
        this.#opened.delete(sessionId)
        unsent.drop(sessionId)
        this.#keepTabs(sessionId, EMPTY_STATE)
        const { sessions, sides } = this.#known
        const others = [...sessions, ...sides].filter(({ id }) => id !== sessionId)
        void this.talks?.only(others.map(({ id }) => id))
        return this.#show(inLists(others))
      }
      case "agents":
        return this.#show({ agents: event.agents, removedAgents: event.removedAgents })
      case "agent_sign_in":
        return this.#show({ signInPages: { ...this.#known.signInPages, [event.agent]: event.url } })
      case "servers":
        return this.#show({ servers: event.servers })
      case "global": {
        const { global } = this.#known
        if (!global) return
        this.#show({ global: { ...global, bench: event.bench } })
        return this.#keepBench(global.session.id, event.bench.tabs)
      }
      case "desktop_closed":
        return this.desktop.ended(event.channel, event.taken)
      case "web_closed":
        return this.web.ended(event.channel, event.taken, event.why)
      case "web_engines":
        return this.#show({ webEngines: event.webEngines })
      case "update":
        return this.#show({ update: event.update })
      case "scheduled":
        return this.#show({ scheduled: event.scheduled })
      case "config":
        return this.#show({ config: wholeConfig(event.config) })
      case "computers":
        return this.#show({ computers: event.computers })
      case "computer_use":
        return this.#show({ computerUse: event.using })
      case "notice":
        return this.onNotice(event.notice)
      case "appearance":
        return this.onAppearance(event.appearance)
      case "folder_icons":
        return this.#show({ folderIcons: event.folderIcons })
      case "state": {
        const opened = this.#opened.get(event.sessionId)
        if (!opened?.ready) return
        opened.view = { ...opened.view, state: { ...opened.view.state, ...event.state } }
        this.#draw()
        return this.#keepTabs(event.sessionId, opened.view.state)
      }
      case "log": {
        const opened = this.#opened.get(event.sessionId)
        opened?.entries.push(...event.entries)
        // The words have just left the composer, and rise from there.
        if (event.entries.some(({ type }) => type === "prompt")) return this.#drawNow()
        // A question is told at once, and the end of the turn.
        const canWait = (opened?.outOfSight || isHidden()) && event.entries.every(({ type }) => type === "update")
        return this.#draw(canWait ? UNSEEN_MS : 0)
      }
    }
  }

  #keepTabs(sessionId: string, { bench: { tabs }, terminal }: SessionState): void {
    this.#keepBench(sessionId, tabs, terminal ? [terminal, ...tabs] : tabs)
  }

  /** What runs in a tab ends with it. One that came from another session has brought it along. */
  #keepBench(sessionId: string, tabs: BenchTab[], terminals: { id: string }[] = tabs): void {
    this.#adopt(sessionId, tabs)
    this.apps.keep(sessionId, tabs)
    this.web.keep(sessionId, tabs)
    this.terminals.keep(sessionId, terminals)
  }

  #adopt(sessionId: string, tabs: BenchTab[]): void {
    this.apps.adopt(sessionId, tabs)
    this.web.adopt(sessionId, tabs)
    this.terminals.adopt(sessionId, tabs)
  }

  #show(change: Partial<NodeView>): void {
    this.#known = { ...this.#known, ...change }
    const { sessions, servers, agents, removedAgents } = this.#known
    const isLeaving = ({ id }: Agent) => this.#leaving.has(`agent ${id}`)
    this.#view =
      this.#leaving.size === 0
        ? this.#known
        : {
            ...this.#known,
            sessions: sessions.filter(({ id }) => !this.#leaving.has(`session ${id}`)),
            servers: servers.filter(({ name }) => !this.#leaving.has(`server ${name}`)),
            agents: agents.filter((agent) => !isLeaving(agent)),
            // Its chats still show its name and its mark.
            removedAgents: [...removedAgents, ...agents.filter(isLeaving)],
          }
    for (const listener of this.#listeners) listener()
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
        opened.view = { ...view, timeline }
      }
      for (const listener of opened.listeners) listener()
      if (opened.listeners.size > 0 && isToRead(sessionId, opened)) void this.#open(sessionId, opened, true)
    }
  }
}

const isListed = ({ parentSessionId, run }: Session) => parentSessionId === undefined && !run
const inLists = (all: Session[]) => ({
  sessions: all.filter(isListed).toSorted((a, b) => b.createdAt - a.createdAt),
  sides: all.filter((session) => !isListed(session)),
})

/** Opens the way to the node this page comes from, or to that of another computer. */
const connectTo = (computerId?: string) => (): LinkSocket => {
  if (!HOSTED) return new WebSocket(linkAddress(computerId))
  const socket = new PageSocket()
  // Loaded only here: a page of a computer has no use for it.
  const play = async () => {
    if (computerId === undefined) (await import("./far/own-node")).playOwn(socket)
    else (await import("./far/far-socket")).playFar(socket, computerId)
  }
  play().catch(() => socket.lose())
  return socket
}

const storageOf = (computerId: string) => async () => (await import("./app-storage")).storageOf(computerId)

/**
 * The node that serves this page, or in development the one behind Vite: whose settings the pages show. A gateway's page
 * has none, and plays it itself.
 */
export const node = new NodeStore(connectTo(), undefined, talksOf(OWN), storageOf(OWN))
// A phone drops the connections of a page nobody looks at: they are made again at once, not with the next try.
if (typeof window !== "undefined") {
  const back = () => {
    if (document.visibilityState !== "visible") return
    node.hurry()
    for (const place of nodes.view().places) {
      place.node.hurry()
      place.node.seen()
    }
  }
  window.addEventListener("online", back)
  window.addEventListener("pageshow", back)
  document.addEventListener("visibilitychange", back)
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") for (const place of nodes.view().places) place.node.keep()
  })
}

/** That one and the other computers', whose chats the pages show too. */
export const nodes = new Nodes(
  node,
  (computerId, kept) => new NodeStore(connectTo(computerId), kept, talksOf(computerId), storageOf(computerId)),
  HOSTED ? undefined : () => isOwnHost(location.hostname),
)

/** The one's that this page comes from. A gateway's page plays it itself: it is online, and has no chats. */
export const useNode = (): NodeView => useSyncExternalStore(node.subscribe, node.view, () => nothingYet)
/** All the computers, and the chats on them. */
export const useNodes = () => useSyncExternalStore(nodes.subscribe, nodes.view, nodes.view)

/** The mark of an agent that Veynode has none for: from whichever computer has it. */
export function useAgentMark(agent: string | undefined): string | undefined {
  const read = () => {
    for (const { view } of nodes.view().places)
      for (const { id, icon } of [...view.agents, ...view.removedAgents])
        if (id === agent && icon !== undefined) return icon
    return undefined
  }
  return useSyncExternalStore(nodes.subscribe, read, read)
}

/** What the pages call the computer they come from: the person may sit at it, or have the page on a phone. */
export function useOwnName(): { isHere: boolean; name: string } {
  const { isHere = false, name = "" } = useNodes().places.find(({ id }) => id === undefined) ?? {}
  return { isHere, name: isHere ? "this computer" : name || "your computer" }
}

/** The computer a session is on, whose node is asked about it. */
export function usePlace(sessionId: string): Place {
  const read = () => nodes.of(sessionId)
  return useSyncExternalStore(nodes.subscribe, read, read)
}

/** The same, but undefined where no computer that is there has it. */
export function usePlaceWith(sessionId: string): Place | undefined {
  const read = () => {
    const place = nodes.of(sessionId)
    return place.node.has(sessionId) ? place : undefined
  }
  return useSyncExternalStore(nodes.subscribe, read, read)
}

/** A chat by its id, also one that is in no list. */
export function useAnySession(sessionId: string): Session | undefined {
  const { sessions, sides } = usePlace(sessionId).view
  const isIt = ({ id }: Session) => id === sessionId
  return sessions.find(isIt) ?? sides.find(isIt)
}

/** All of it, which changes many times a second while an answer is written. */
export function useSession(sessionId: string, seen = true): SessionView {
  return useSessionOn(usePlace(sessionId).node, sessionId, itself, seen)
}
/** One thing of it: draws only when that is another. What is picked is in the view as it is, not made from it. */
export function useOfSession<T>(sessionId: string, pick: (view: SessionView) => T): T {
  return useSessionOn(usePlace(sessionId).node, sessionId, pick)
}

const itself = (view: SessionView) => view
const stateOf = (view: SessionView) => view.state

/** Without an id there is none yet. */
function useSessionOn<T>(
  there: NodeStore,
  sessionId: string | undefined,
  pick: (view: SessionView) => T,
  seen = true,
): T {
  const isSeen = useRef(seen)
  useLayoutEffect(() => {
    isSeen.current = seen
  }, [seen])
  const subscribe = useCallback(
    (listener: () => void) => {
      if (sessionId === undefined) return () => {}
      let later: ReturnType<typeof setTimeout> | undefined
      const leave = there.subscribeSession(sessionId, () => {
        if (isSeen.current) return listener()
        later ??= setTimeout(() => {
          later = undefined
          listener()
        }, UNSEEN_MS)
      })
      return () => {
        clearTimeout(later)
        leave()
      }
    },
    [there, sessionId],
  )
  return useSyncExternalStore(
    subscribe,
    () => pick(sessionId === undefined ? notLoaded : there.session(sessionId)),
    () => pick(notLoaded),
  )
}

/**
 * The session that is about to be started there, its id once it has one, with this agent in this folder. `refusal`: why
 * there is none, such as a folder that is gone.
 */
export function useDraft({ node: there, view }: Place, agent: string | undefined, cwd: string | undefined) {
  const online = view.status === "online"
  const [draft, setDraft] = useState<string>()
  const [refusal, setRefusal] = useState<Error>()
  useEffect(() => {
    if (!online || agent === undefined) return
    let current = true
    there.draft(agent, cwd).then(
      (id) => current && setDraft(id),
      // When the connection went, the next one makes another.
      (error: Error) => current && !(error instanceof Disconnected) && setRefusal(error),
    )
    return () => {
      current = false
      setDraft(undefined)
      setRefusal(undefined)
    }
  }, [there, online, agent, cwd])
  const state = useSessionOn(there, draft, stateOf)
  return { id: draft, state: refusal ? REFUSED_STATE : state, refusal }
}
