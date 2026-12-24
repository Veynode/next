import { type BenchTab, type Method, type Params, type Results, tabOf, WEB, type WindowBridge } from "@veynode/protocol"

type Request = <M extends Method>(method: M, params: Params<M>) => Promise<Results[M]>
type Send = (channel: number, payload: Uint8Array) => void

/** What shows the page of a tab. */
export type WebViewer = {
  /** Its tab is this session's now. */
  moved: (sessionId: string) => void
  /** `kind`: one of `WEB`. */
  hear: (kind: number, payload: Uint8Array) => void
  /** It has ended. `taken`: another page of the app shows it now. */
  closed: (taken: boolean, why?: string) => void
  /** Its tab is not there any more. */
  gone: () => void
}

/** The terminals count from 1 on the same connection, the desktops from the middle, and these after them. */
const FIRST_CHANNEL = 0xc0000000

const encoder = new TextEncoder()

/** The web pages in the tabs beside the sessions, for whoever shows them: see `WEB` of the protocol. */
export class WebStore {
  readonly #viewers = new Map<number, { sessionId: string; tabId: string; viewer: WebViewer }>()
  #lastChannel = FIRST_CHANNEL

  constructor(
    private readonly request: Request,
    private readonly sendTo: Send,
  ) {}

  /** `here`: the id of the webview in this window that has the page. The node only has to know that. */
  open(sessionId: string, tabId: string, here: number | undefined, viewer: WebViewer) {
    const channel = ++this.#lastChannel
    this.#viewers.set(channel, { sessionId, tabId, viewer })
    return {
      opened: this.request("web/open", { sessionId, tabId, channel, here: here !== undefined, page: here }),
      send: (text: string) => {
        const bytes = encoder.encode(text)
        const payload = new Uint8Array(bytes.length + 1)
        payload[0] = WEB.text
        payload.set(bytes, 1)
        this.sendTo(channel, payload)
      },
      close: () => {
        if (this.#viewers.delete(channel)) this.request("channel/close", { channel }).catch(() => {})
      },
    }
  }

  hear(channel: number, payload: Uint8Array): void {
    if (payload.length > 0) this.#viewers.get(channel)?.viewer.hear(payload[0]!, payload.subarray(1))
  }

  ended(channel: number, taken: boolean, why?: string): void {
    const { viewer } = this.#viewers.get(channel) ?? {}
    this.#viewers.delete(channel)
    viewer?.closed(taken, why)
  }

  /** These tabs are the session's now, whichever they came from. */
  adopt(sessionId: string, tabs: BenchTab[]): void {
    for (const one of this.#viewers.values()) {
      if (one.sessionId === sessionId || !tabs.some(({ id }) => id === tabOf(one.tabId))) continue
      one.sessionId = sessionId
      one.viewer.moved(sessionId)
    }
  }

  /** Ends the session's pages that have no tab any more, whichever device closed it. */
  keep(sessionId: string, tabs: BenchTab[]): void {
    for (const [channel, one] of this.#viewers) {
      if (one.sessionId !== sessionId || tabs.some(({ id }) => id === tabOf(one.tabId))) continue
      this.#viewers.delete(channel)
      this.request("channel/close", { channel }).catch(() => {})
      one.viewer.gone()
    }
  }
}

/** What the window of `vn desktop` gives this page. Undefined in a browser. */
export const windowBridge = (): WindowBridge | undefined =>
  typeof window === "undefined" ? undefined : (window as { veynode?: WindowBridge }).veynode
