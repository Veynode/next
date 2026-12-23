import { AppHost, type ChatApp } from "@veynode/chat/log"
import type { BenchTab, Method, Params, Results } from "@veynode/protocol"

import { BASE, HOSTED } from "./hosted"
import { Disconnected } from "./link"
import { isOwnHost } from "./nodes"
import { unsent } from "./unsent"

/** The tab with an App in it, by the App's id. */
const appOf = (tab: BenchTab) => (tab.kind === "app" ? [tab.appId] : tab.kind === "own" ? [tab.app] : [])

type Request = <M extends Method>(method: M, params: Params<M>) => Promise<Results[M]>

const keyOf = (sessionId: string, appId: string) => `${sessionId} ${appId}`

/** Apps out of sight that go on running. The one that was left longest ago goes first. */
const MOST_PARKED = 6
/** As wide as the left edge of a phone's screen that the swipe back takes. */
const MARGIN = 16

/**
 * The Apps that run in this page, by session. One has its tab in the bench, or is the last of the conversation and runs
 * there. It lives on while the person looks at something else, so that it is as they left it when they come back, and
 * ends with its tab, or when another one is the last.
 */
export class AppStore {
  /** An App wants to lead somewhere. The app's root asks the person. */
  onLink: (url: string, sessionId: string) => void = () => {}
  /** Something the person pressed in one of Veynode's own Apps failed out of its sight. */
  onFail: (message: string) => void = () => {}
  readonly #request: Request
  /** The one looked at last is the last. */
  readonly #hosts = new Map<string, { sessionId: string; appId: string; host: AppHost }>()
  /** The Apps with a tab, by session, and the one that runs in its conversation. */
  readonly #tabs = new Map<string, Set<string>>()
  readonly #inTalk = new Map<string, string>()
  /** How high an App is in its conversation. Null: it has only its card there. */
  readonly #heights = new Map<string, number | null>()
  readonly #listeners = new Set<() => void>()

  constructor(request: Request) {
    this.#request = request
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
      if (this.#heights.get(key) === height) return
      this.#heights.set(key, height)
      for (const listener of this.#listeners) listener()
    }
    const host = new AppHost(app, {
      onOpen: () => this.#request("app/open", at),
      // It is an address of this computer's own (`*.localhost`), on a phone too. The policy of the hosted page is also
      // that of what is put into a frame, so there the service has it.
      sandbox: (url) =>
        HOSTED ? `${BASE}api/app${new URL(url).search}` : isOwnHost(location.hostname) ? url : undefined,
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
      onNote: (text) => void this.#request("app/note", { ...at, text }).catch(() => {}),
      // In the composer, where the person reads it, changes it and sends it.
      onMessage: (text) => unsent.add(sessionId, text),
      onFiles: own
        ? (files) => {
            for (const file of files)
              if (file.text === undefined) unsent.addFile(sessionId, file.path)
              else unsent.addSelection(sessionId, file)
          }
        : undefined,
      onLink: (url) => this.onLink(url, sessionId),
      // Ours has its own.
      margin: own ? 0 : MARGIN,
      onHeight: setHeight,
      onFail: own ? (message) => this.onFail(message) : undefined,
    })
    this.#hosts.set(key, { ...at, host })
    this.#tidy()
    return host
  }

  /** Ends the session's Apps that have no tab any more, whichever device closed it. */
  keep(sessionId: string, tabs: BenchTab[]): void {
    this.#tabs.set(sessionId, new Set(tabs.flatMap(appOf)))
    this.#end(sessionId)
  }

  #end(sessionId: string): void {
    const kept = new Set([...(this.#tabs.get(sessionId) ?? []), this.#inTalk.get(sessionId)])
    for (const [key, one] of this.#hosts)
      if (one.sessionId === sessionId && !kept.has(one.appId)) this.#stop(key, one.host)
  }

  /** Tells every App that runs. */
  themeChanged(): void {
    for (const { host } of this.#hosts.values()) host.themeChanged()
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
