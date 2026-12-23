import { type Method, type Params, readOutput, type Results, type TerminalOutput } from "@veynode/protocol"

import { Disconnected } from "./link"

type Request = <M extends Method>(method: M, params: Params<M>) => Promise<Results[M]>
type Send = (channel: number, payload: Uint8Array) => void

export type Grid = { cols: number; rows: number }
/** What draws a terminal. It keeps what was printed, also while nobody looks at it. */
export type TerminalScreen = {
  show: (output: TerminalOutput) => void
  /** Nobody else says how large it is now: there is no connection. */
  fit: (grid: Grid) => void
  themeChanged: () => void
  end: () => void
}

/** As many that nobody looks at keep what they drew: each has 10 MB, on a wide screen 30. */
const KEPT = 3

/** So much is dealt with before the node hears of it. */
const ACK_BYTES = 64 * 1024

/** One terminal of the node, as this page has it: how far it has read, and the channel while someone looks at it. */
export class Terminal {
  screen: TerminalScreen | undefined
  /** Its tab may go to another one. */
  sessionId: string
  readonly #tabId: string
  readonly #store: TerminalStore
  #grid: Grid | undefined
  #channel: number | undefined
  #position = 0
  #dealtWith = 0

  constructor(sessionId: string, tabId: string, store: TerminalStore) {
    this.sessionId = sessionId
    this.#tabId = tabId
    this.#store = store
  }

  /** Someone looks at it, where so much of it fits. It goes on where it was left. */
  async open(grid: Grid): Promise<void> {
    this.#store.taken(this.#tabId)
    this.#grid = grid
    this.#dealtWith = 0
    this.#channel = this.#store.channelFor(this)
    const at = { sessionId: this.sessionId, tabId: this.#tabId, channel: this.#channel }
    await this.#store.request("terminal/open", { ...at, after: this.#position, ...grid }).catch((error: unknown) => {
      // The next connection opens it.
      if (!(error instanceof Disconnected)) throw error
      this.#fitAlone(grid)
    })
  }

  #fitAlone(grid: Grid): void {
    if (this.#grid === grid) this.screen?.fit(grid)
  }

  /** The connection is there again. */
  again(): void {
    if (this.#grid) this.open(this.#grid).catch(() => {})
  }

  /** No page has it any more. */
  leave(): void {
    this.close()
    this.#store.left(this.#tabId, this)
  }

  /** Nobody looks at it. */
  close(): void {
    this.#grid = undefined
    if (this.#channel === undefined) return
    this.#store.closeChannel(this.#channel)
    this.#channel = undefined
  }

  resize(grid: Grid): void {
    if (!this.#grid || (grid.cols === this.#grid.cols && grid.rows === this.#grid.rows)) return
    this.#grid = grid
    // Without a connection the next one opens it at this size.
    if (this.#channel !== undefined)
      this.#store.request("terminal/resize", { channel: this.#channel, ...grid }).catch((error: unknown) => {
        if (error instanceof Disconnected) this.#fitAlone(grid)
      })
  }

  type(text: string): void {
    if (this.#channel !== undefined) this.#store.send(this.#channel, new TextEncoder().encode(text))
  }

  /** Another shell, once this one has ended. */
  async restart(): Promise<void> {
    await this.#store.request("terminal/restart", { sessionId: this.sessionId, tabId: this.#tabId })
  }

  hear(output: TerminalOutput): void {
    this.screen?.show(output)
    this.#position = output.position
    this.#dealtWith += output.bytes.length
    if (this.#dealtWith < ACK_BYTES || this.#channel === undefined) return
    this.#store.request("channel/ack", { channel: this.#channel, bytes: this.#dealtWith }).catch(() => {})
    this.#dealtWith = 0
  }
}

/** The terminals this page shows and the few it has left last, by tab. */
export class TerminalStore {
  readonly #terminals = new Map<string, Terminal>()
  /** The tabs of those that are in no page any more, the last one left at the end. */
  readonly #left = new Set<string>()
  readonly #channels = new Map<number, Terminal>()
  #lastChannel = 0

  constructor(
    readonly request: Request,
    readonly send: Send,
  ) {}

  get(sessionId: string, tabId: string): Terminal {
    const known = this.#terminals.get(tabId)
    // The page that asks is about to show it, and the one before it leaves its own only then.
    this.taken(tabId)
    if (known) return known
    const terminal = new Terminal(sessionId, tabId, this)
    this.#terminals.set(tabId, terminal)
    return terminal
  }

  taken(tabId: string): void {
    this.#left.delete(tabId)
  }

  /** Lets go of the one that was left longest ago: the node still has what it printed last. */
  left(tabId: string, terminal: Terminal): void {
    if (this.#terminals.get(tabId) !== terminal) return
    this.#left.delete(tabId)
    this.#left.add(tabId)
    const [oldest] = this.#left
    if (oldest !== undefined && this.#left.size > KEPT) this.#letGo(oldest)
  }

  #letGo(tabId: string): void {
    const terminal = this.#terminals.get(tabId)
    this.#terminals.delete(tabId)
    this.#left.delete(tabId)
    terminal?.close()
    terminal?.screen?.end()
  }

  channelFor(terminal: Terminal): number {
    this.#channels.set(++this.#lastChannel, terminal)
    return this.#lastChannel
  }

  closeChannel(channel: number): void {
    this.#channels.delete(channel)
    this.request("channel/close", { channel }).catch(() => {})
  }

  hear(channel: number, payload: Uint8Array): void {
    this.#channels.get(channel)?.hear(readOutput(payload))
  }

  /** The channels went with the connection before this one. */
  online(): void {
    const open = new Set(this.#channels.values())
    this.#channels.clear()
    for (const terminal of open) terminal.again()
  }

  /** Tells every terminal that is shown. The others hear of it when they are. */
  themeChanged(): void {
    for (const { screen } of this.#terminals.values()) screen?.themeChanged()
  }

  /** These tabs are the session's now, whichever they came from. */
  adopt(sessionId: string, tabs: { id: string }[]): void {
    for (const { id } of tabs) {
      const terminal = this.#terminals.get(id)
      if (terminal) terminal.sessionId = sessionId
    }
  }

  /** Lets go of the session's terminals that have no tab any more, whichever device closed it. */
  keep(sessionId: string, tabs: { id: string }[]): void {
    for (const [tabId, terminal] of this.#terminals)
      if (terminal.sessionId === sessionId && !tabs.some(({ id }) => id === tabId)) this.#letGo(tabId)
  }
}
