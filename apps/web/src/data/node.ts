import type { Around } from "@veynode/chat/log"
import {
  type Agent,
  type AgentInfo,
  type Appearance,
  type BenchTab,
  type Computer,
  type ComputerUse,
  type Config,
  defaultConfig,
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
import { Disconnected, Link, type LinkSocket, type LinkStatus, type NodeEvent, PageSocket } from "./link"
import { judgeKey, linkAddress } from "./link-key"
import { isOwnHost, Nodes, OWN, type Place } from "./nodes"
import { awake, notLoaded, OpenSessions, type SessionView, UNSEEN_MS } from "./open-sessions"
import { Parts } from "./parts"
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

/** Of one that the node did not start. */
const REFUSED_STATE: SessionState = { ...notLoaded.state, starting: false }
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
/** How long a prompt waits for a new connection, before the person has its words back. */
const AWAY_MS = 10_000
/** One that is what the connection breaks at would come again and again. */
const MOST_TRIES = 3
/** `randomUUID` is only there over HTTPS. */
const madeId = () => crypto.getRandomValues(new Uint32Array(4)).join("-")

type Listener = () => void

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
  readonly #sessions: OpenSessions
  #link: Link
  #started = false
  /** Until more is said of a connection that went. */
  #patience: ReturnType<typeof setTimeout> | undefined
  #draft: Draft | undefined
  /** What the person set for the next session, by agent: it holds when they choose another folder. */
  #chosen = new Map<string, Params<"session/create">["config"]>()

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
    this.#sessions = new OpenSessions(
      {
        request: (method, params) => this.request(method, params),
        isOnline: () => this.#link.status === "online",
        has: (sessionId) => this.has(sessionId),
        onTabs: (sessionId, state) => this.#keepTabs(sessionId, state),
      },
      talks,
    )
    if (kept) this.#known = this.#view = { ...nothingYet, ...kept }
    this.#link = new Link(connect, {
      status: () => {
        const before = this.#known.status
        this.#show({ status: this.#link.status })
        this.#follow(before)
        if (this.#link.status === "locked") judgeKey(false)
        if (this.#link.status !== "online") this.#sessions.offline()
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
    this.#sessions.end()
    if (this.#known.global) this.#keepBench(this.#known.global.session.id, [])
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
    await this.#sessions.read(sessionId)
    return sessionId
  }

  /** What is said in the sessions, for the pages that show them: each of these is explained in `OpenSessions`. */
  subscribeSession(sessionId: string, listener: Listener): () => void {
    this.#start()
    return this.#sessions.subscribe(sessionId, listener)
  }
  session = (sessionId: string): SessionView => this.#sessions.view(sessionId)
  readAhead(sessionId: string): Promise<void> {
    return this.#sessions.readAhead(sessionId)
  }
  looked(sessionId: string): void {
    this.#sessions.looked(sessionId)
  }
  readEarlier(sessionId: string, rows?: Around, isClose?: boolean): Promise<void> {
    return this.#sessions.readEarlier(sessionId, rows, isClose)
  }
  readLater(sessionId: string, rows?: Around): Promise<void> {
    return this.#sessions.readLater(sessionId, rows)
  }
  seesEnd(sessionId: string, sees: boolean): void {
    this.#sessions.seesEnd(sessionId, sees)
  }
  toEnd(sessionId: string): Promise<void> {
    return this.#sessions.toEnd(sessionId)
  }
  readEnd(sessionId: string): void {
    this.#sessions.readEnd(sessionId)
  }
  seen(): void {
    this.#sessions.seen()
  }
  keep(): void {
    this.#sessions.keep()
  }

  prompt(sessionId: string, prompt: PromptContent[]): Promise<void> {
    return this.#sessions.atEnd(sessionId, () => this.#send(sessionId, prompt))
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
    this.#sessions.changeTabs(sessionId, change)
  }

  #start(): void {
    if (this.#started) return
    this.#started = true
    this.#link.start()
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
        this.#sessions.online()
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
        this.#sessions.forget(sessionId)
        unsent.drop(sessionId)
        this.#keepBench(sessionId, [])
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
      case "state":
        return this.#sessions.hearState(event.sessionId, event.state)
      case "log":
        return this.#sessions.hearLog(event.sessionId, event.entries)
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
