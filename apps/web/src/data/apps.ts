import { AppHost, type ChatApp } from "@veynode/chat/log"
import { type BenchTab, type Method, type Params, type Results, serverOfKey, SHARED_SANDBOX } from "@veynode/protocol"

import { BASE, HOSTED } from "./hosted"
import { Disconnected } from "./link"
import type { AppStorage } from "./app-storage"
import { isOwnHost } from "./nodes"
import { NEW_CHAT, unsent } from "./unsent"

/** The tab with an App in it, by the App's id. */
const appOf = (tab: BenchTab) => (tab.kind === "app" ? [tab.appId] : tab.kind === "own" ? [tab.app] : [])

type Request = <M extends Method>(method: M, params: Params<M>) => Promise<Results[M]>

const keyOf = (sessionId: string, appId: string) => `${sessionId} ${appId}`

/** Apps out of sight that go on running. The one that was left longest ago goes first. */
const MOST_PARKED = 6
/** A node ends the program behind an App after five minutes in which nobody asked anything of it. */
const STAY_MS = 2 * 60_000
/** As wide as the left edge of a phone's screen that the swipe back takes. */
const MARGIN = 16

/** `at`: what it is asked for with. Its tab may go to another session. `server`: the key of its server. */
type Running = { at: { sessionId: string; appId: string }; server: string | undefined; host: AppHost }

/** What the Apps keep in this browser. It is loaded with the first of them. `boxOf`: whose is where, by its server's key. */
export type Keeping = { load: () => Promise<AppStorage>; boxOf: (server: string) => string }

/**
 * The Apps that run in this page, by session. One has its tab in the bench, or is the last that the agent brought and
 * runs in the conversation. It lives on while the person looks at something else, so that it is as they left it when
 * they come back, and ends with its tab, or when another one is the last.
 */
export class AppStore {
  /** An App wants to lead somewhere. The app's root asks the person. `server`: the key of the App's. */
  onLink: (url: string, sessionId: string, server: string) => void = () => {}
  /** Something the person pressed in one of Veynode's own Apps failed out of its sight. */
  onFail: (message: string) => void = () => {}
  /** Whether the person lets the Apps of a server use the microphone, by its key. Undefined: they were not asked. */
  mayListen: (server: string) => boolean | undefined = () => false
  /** An App wants to use it. The app's root asks the person. */
  onAskToListen: (server: string) => void = () => {}
  readonly #request: Request
  readonly #keeping: Keeping | undefined
  #loading: Promise<AppStorage> | undefined
  #storage: AppStorage | undefined
  /** Not a terminal, nor Global. */
  readonly #hasAgent: (sessionId: string) => boolean
  /** The one looked at last is the last. */
  readonly #hosts = new Map<string, Running>()
  #isStaying = false
  /** The Apps with a tab, by session, and the one that runs in its conversation. */
  readonly #tabs = new Map<string, Set<string>>()
  readonly #inTalk = new Map<string, string>()
  /** How high an App is in its conversation. Null: it has only its card there. */
  readonly #heights = new Map<string, number | null>()
  readonly #listeners = new Set<() => void>()

  constructor(request: Request, hasAgent: (sessionId: string) => boolean, keeping?: Keeping) {
    this.#keeping = keeping
    this.#request = request
    this.#hasAgent = hasAgent
  }

  subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener)
    return () => this.#listeners.delete(listener)
  }

  /** Undefined: it has not said it yet. */
  height = (sessionId: string, appId: string): number | null | undefined => this.#heights.get(keyOf(sessionId, appId))

  /** The App that runs in the session's conversation now. The one before ends, unless it has a tab. */
  setInTalk(sessionId: string, appId: string | undefined): void {
    if (this.#inTalk.get(sessionId) === appId) return
    if (appId === undefined) this.#inTalk.delete(sessionId)
    else this.#inTalk.set(sessionId, appId)
    this.#end(sessionId)
  }

  /** The running App for a call, or one of Veynode's own. It starts when its place shows it. */
  host(sessionId: string, app: ChatApp, own = false): AppHost {
    const key = keyOf(sessionId, app.id)
    const known = this.#hosts.get(key)
    if (known) return known.host
    const at = { sessionId, appId: app.id }
    const setHeight = (height: number | null) => {
      const key = keyOf(at.sessionId, at.appId)
      if (this.#heights.get(key) === height) return
      this.#heights.set(key, height)
      for (const listener of this.#listeners) listener()
    }
    // Ours keeps nothing by itself.
    const keeps = !own && this.#keeping !== undefined
    const { server } = app
    const box = this.#keeping?.boxOf(server) ?? ""
    const openStorage = async () => {
      // Two may start at once, and share it.
      this.#storage = await (this.#loading ??= this.#keeping?.load())
      await this.#storage?.open(box)
    }
    const host = new AppHost(app, {
      onOpen: async () => {
        const [page] = await Promise.all([
          this.#request("app/open", at),
          // Without it the App runs all the same.
          keeps && openStorage().catch(() => {}),
        ])
        return page
      },
      stored: keeps ? () => this.#storage?.of(box) ?? {} : undefined,
      onStored: (key, value) => this.#storage?.change(box, key, value),
      // It is an address of this computer's own (`*.localhost`), on a phone too. The policy of the hosted page is also
      // that of what is put into a frame, so there the service has it.
      sandbox: (url) =>
        HOSTED
          ? `${BASE.slice(0, -1)}${SHARED_SANDBOX}${new URL(url).search}`
          : isOwnHost(location.hostname)
            ? url
            : undefined,
      onCall: async (tool, args, how) => {
        try {
          return await this.#request("app/call", { ...at, tool, arguments: args, ...how })
        } catch (error) {
          // It cannot show what it has without the person: it has only its card, and asks once that is opened.
          if (how.unasked && !(error instanceof Disconnected)) setHeight(null)
          throw error
        }
      },
      onRead: (uri) => this.#request("app/read", { ...at, uri }),
      onNote: (text, pressed) => void this.#request("app/note", { ...at, text, pressed }).catch(() => {}),
      // In the composer, where the person reads it, changes it and sends it. Without an agent that is a new chat's.
      onMessage: (text) => {
        if (this.#hasAgent(at.sessionId)) return unsent.add(at.sessionId, text)
        if (host.parked) throw new Error("The person does not look at the App now")
        unsent.add(NEW_CHAT, text)
      },
      onFiles: own
        ? (files) => {
            for (const file of files)
              if (file.text === undefined) unsent.addFile(at.sessionId, file.path)
              else unsent.addSelection(at.sessionId, file)
          }
        : undefined,
      onLink: (url) => this.onLink(url, at.sessionId, server),
      // Ours has its own.
      margin: own ? 0 : MARGIN,
      onHeight: setHeight,
      mayListen: () => this.mayListen(server),
      onAskToListen: () => this.onAskToListen(server),
      onFail: own ? (message) => this.onFail(message) : undefined,
    })
    this.#hosts.set(key, { at, server: own ? undefined : server, host })
    this.#tidy()
    this.#stay()
    return host
  }

  /** The one that has started already, whatever the page knows of it. */
  running = (sessionId: string, appId: string): AppHost | undefined => this.#hosts.get(keyOf(sessionId, appId))?.host

  /** These tabs are the session's now. An App that came with one from another session goes on, for this one. */
  adopt(sessionId: string, tabs: BenchTab[]): void {
    for (const tab of tabs) {
      const own = this.#tabs.get(sessionId) ?? new Set()
      // Veynode's own have the same id in every session, and stay in theirs.
      if (tab.kind !== "app" || own.has(tab.appId)) continue
      // From where it has a tab: one that only runs in a conversation stays there.
      const [was, one] =
        [...this.#hosts].find(
          ([, { at }]) =>
            at.appId === tab.appId && at.sessionId !== sessionId && this.#tabs.get(at.sessionId)?.has(at.appId),
        ) ?? []
      if (was === undefined || !one) continue
      const key = keyOf(sessionId, tab.appId)
      // The conversation here may have begun it once more.
      const inTalk = this.#hosts.get(key)
      if (inTalk) this.#stop(key, inTalk.host)
      this.#hosts.delete(was)
      one.at.sessionId = sessionId
      this.#hosts.set(key, one)
      this.#tabs.set(sessionId, own.add(tab.appId))
    }
  }

  /** Ends the session's Apps that have no tab any more, whichever device closed it. */
  keep(sessionId: string, tabs: BenchTab[]): void {
    this.#tabs.set(sessionId, new Set(tabs.flatMap(appOf)))
    this.#end(sessionId)
  }

  #end(sessionId: string): void {
    const kept = new Set([...(this.#tabs.get(sessionId) ?? []), this.#inTalk.get(sessionId)])
    for (const [key, one] of this.#hosts)
      if (one.at.sessionId === sessionId && !kept.has(one.at.appId)) this.#stop(key, one.host)
  }

  /** Tells every App that runs. */
  themeChanged(): void {
    for (const { host } of this.#hosts.values()) host.themeChanged()
  }

  /** The person has said which of them may use the microphone. */
  microphonesChanged(): void {
    for (const { host } of this.#hosts.values()) host.microphoneChanged()
  }

  /**
   * An App may show for long what comes to it by a way of its own, such as a screen, and ask nothing meanwhile. While the
   * person sees it, its server does not rest.
   */
  #stay(): void {
    if (this.#isStaying) return
    this.#isStaying = true
    setInterval(() => {
      if (document.visibilityState !== "visible") return
      const inFront = [...this.#hosts.values()].flatMap(({ host, server }) =>
        server !== undefined && host.inFront ? [server] : [],
      )
      for (const server of new Set(inFront))
        // One that is away has nothing to keep.
        void this.#request("server/stay", serverOfKey(server)).catch(() => {})
    }, STAY_MS)
  }

  #tidy(): void {
    const parked = [...this.#hosts].filter(([, { host }]) => host.parked && host.read().status !== "off")
    for (const [key, { host }] of parked.slice(0, -MOST_PARKED)) this.#stop(key, host)
  }

  #stop(key: string, host: AppHost): void {
    this.#hosts.delete(key)
    void host.stop()
  }
}
