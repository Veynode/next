import {
  LOCKED,
  type Method,
  type NodeMessage,
  packFrame,
  type Params,
  OLDEST_PROTOCOL,
  PROTOCOL_VERSION,
  readFrame,
  type Results,
} from "@veynode/protocol"

/** `outdated`: this page and the node speak different versions. `locked`: it wants its key, see link-key.ts. */
export type LinkStatus = "connecting" | "online" | "offline" | "outdated" | "locked"
export type NodeEvent = Extract<NodeMessage, { event: string }>

/** It was not refused: there was no connection, or it went before the answer came. */
export class Disconnected extends Error {
  constructor(message = "Veynode is not connected") {
    super(message)
  }
}

const FIRST_RETRY_MS = 500
const LAST_RETRY_MS = 10_000

type Waiting = { resolve: (result: never) => void; reject: (error: Error) => void }

/** The connection to the node: it comes back by itself, and starts every time with a `hello`. */
export class Link {
  status: LinkStatus = "connecting"
  /** Nobody is there to answer: it does not try until it is told otherwise. */
  away = false
  #socket: WebSocket | undefined
  #waiting = new Map<number, Waiting>()
  #lastId = 0
  #retry = FIRST_RETRY_MS
  #again: ReturnType<typeof setTimeout> | undefined

  constructor(
    private readonly connect: () => WebSocket,
    private readonly on: {
      status: () => void
      event: (event: NodeEvent) => void
      channel: (channel: number, payload: Uint8Array) => void
    },
  ) {}

  start(): void {
    if (this.away) return this.#become("offline")
    const socket = this.connect()
    this.#socket = socket
    socket.binaryType = "arraybuffer"
    socket.onmessage = ({ data }: MessageEvent<string | ArrayBuffer>) => {
      if (typeof data === "string") return this.#hear(JSON.parse(data) as NodeMessage)
      const { channel, payload } = readFrame(new Uint8Array(data))
      this.on.channel(channel, payload)
    }
    // A socket that could not open closes too.
    socket.onclose = ({ code }) => {
      this.#lose(code === LOCKED ? "locked" : "offline")
      if (this.away) return
      this.#again = setTimeout(() => this.start(), this.#retry)
      this.#retry = Math.min(this.#retry * 2, LAST_RETRY_MS)
    }
  }

  /** Tries again now, if it waits for that. */
  hurry(): void {
    if (this.#socket) return
    clearTimeout(this.#again)
    this.#retry = FIRST_RETRY_MS
    this.start()
  }

  /** Ends it for good. */
  stop(): void {
    clearTimeout(this.#again)
    const socket = this.#socket
    if (socket) {
      socket.onmessage = null
      socket.onclose = null
      socket.close()
    }
    this.#lose("offline")
  }

  request<M extends Method>(method: M, params: Params<M>): Promise<Results[M]> {
    const socket = this.#socket
    if (!socket || this.status !== "online") return Promise.reject(new Disconnected())
    const id = ++this.#lastId
    return new Promise((resolve, reject) => {
      this.#waiting.set(id, { resolve, reject })
      socket.send(JSON.stringify({ id, method, params }))
    })
  }

  /** Without a connection it goes nowhere. */
  send(channel: number, payload: Uint8Array): void {
    if (this.status === "online") this.#socket?.send(packFrame(channel, payload))
  }

  #hear(message: NodeMessage): void {
    if ("event" in message) {
      if (message.event === "hello") {
        this.#retry = FIRST_RETRY_MS
        if (message.protocol < OLDEST_PROTOCOL || PROTOCOL_VERSION < message.oldest) return this.#become("outdated")
        this.status = "online"
      }
      if (this.status === "online") this.on.event(message)
      return
    }
    const waiting = this.#waiting.get(message.id)
    this.#waiting.delete(message.id)
    if ("error" in message) waiting?.reject(new Error(message.error))
    else waiting?.resolve(message.result as never)
  }

  #lose(status: LinkStatus): void {
    this.#socket = undefined
    for (const { reject } of this.#waiting.values()) reject(new Disconnected("The connection was lost"))
    this.#waiting.clear()
    this.#become(status)
  }

  #become(status: LinkStatus): void {
    this.status = status
    this.on.status()
  }
}
