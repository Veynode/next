/**
 * The host's side of an MCP App (spec 2026-01-26, SEP-1865): JSON-RPC over postMessage. Pure:
 * it is handed messages and posts replies, and knows nothing of iframes, so it is tested as is.
 *
 * What an App may do is not decided here: its handlers ask the node, which knows the tools.
 */
import type { AppResult, FileSelection } from "@veynode/protocol"

export type ChatApp = {
  id: string
  /** What a person calls it ("Price preview"), and the MCP server it comes from. Drawn by us, never by the App. */
  title: string
  server: string
  /** The id of the other computer that is on. */
  of?: string | undefined
  input: Record<string, unknown>
  /** The agent's call that brought it, and the tool. One of Veynode's own has none. */
  call?: { id: string; tool: string } | undefined
  /** Undefined while the tool works; null when it was stopped or failed. */
  result?: AppResult | null | undefined
}

/** A file on the chat's computer that goes along with the next words, or what is selected in it. */
type GivenFile = { path: string; text?: undefined } | FileSelection

/** An edit the agent made in the conversation: the part of a file it changed, or all of it. */
export type ChatEdit = { oldText: string | null; newText: string }

/** What an App may keep, in characters: names and texts together. */
export const MOST_STORED = 1_000_000

type Json = Record<string, unknown>

export type AppHandlers = {
  /** The App has started, and can be looked at. Again each time its page loads. */
  onReady?: (() => void) | undefined
  /** The App calls a tool of its server. Rejected when it may not, or the person says no. */
  onCall: (tool: string, args: Record<string, unknown>) => Promise<AppResult>
  onRead: (uri: string) => Promise<AppResult>
  /** What the agent should know with the next message; each one replaces the last. */
  onNote: (text: string | null) => void
  /** The App wants to say something for the person. */
  onMessage: (text: string) => void
  /** Only ever an http or https address. */
  onLink: (url: string) => void
  /** So many px high is what it shows. It says so again whenever that changes. */
  onSize?: ((height: number) => void) | undefined
  /** It wants all the room there is. Whether it gets that. */
  onExpand?: (() => boolean) | undefined
  /** What its frame was given of what it asked for, by the spec's names. */
  given?: (() => Json) | undefined
  /** A field in it has got the focus, or lost it. Only Veynode's own Apps say so. */
  onTyping?: ((typing: boolean) => void) | undefined
  /** It has no storage of its own, and this is a change to what we keep for it. Null: the text is gone, or all of them. */
  onStored?: ((key: string | null, value: string | null) => void) | undefined
  /** The texts of what the agent changed in a file. Undefined: this App is told of no changes. */
  onEdits?: ((path: string) => Promise<ChatEdit[]> | undefined) | undefined
  /** The person gives these to the chat. Undefined: from this App they cannot. */
  onFiles?: ((files: GivenFile[]) => void) | undefined
}

const isObject = (v: unknown): v is Json => typeof v === "object" && v !== null && !Array.isArray(v)

const isTextOrNull = (v: unknown): v is string | null => v === null || typeof v === "string"

const NOT_FOUND = -32601
const INVALID = -32602
const FAILED = -32000
const TEARDOWN = "teardown"
/** How long an App has to put its things away. */
const TEARDOWN_MS = 500

export class AppBridge {
  /** It has shaken hands, and listens. */
  ready = false
  /** The result went out: there is one for each start of the App. */
  private told = false
  /** What changed after the App was told all and before it listens. */
  private missed: Json = {}
  private tornDown: (() => void) | undefined
  /** Which start of its page this is. */
  load = 0

  constructor(
    private app: ChatApp,
    private readonly handlers: AppHandlers,
    private readonly post: (message: Json) => void,
    /** theme, styles, displayMode, containerDimensions, … read when the App asks. */
    private readonly context: () => Json,
  ) {}

  /** The tool may still have been working when the App started. */
  update(app: ChatApp) {
    this.app = app
    if (this.ready) this.tellResult()
  }

  /** Only changed fields are sent; nothing goes out before the App says it is initialized. */
  contextChanged(patch: Json) {
    if (this.ready) this.notify("ui/notifications/host-context-changed", patch)
    else this.missed = { ...this.missed, ...patch }
  }

  /** Its frame loads again: it hears nothing until it has shaken hands. */
  restart() {
    this.load++
    this.ready = false
  }

  /** Before its frame goes: done when the App says so, or does not answer. */
  teardown(): Promise<void> {
    if (!this.ready) return Promise.resolve()
    this.ready = false
    return new Promise((resolve) => {
      this.tornDown = resolve
      setTimeout(resolve, TEARDOWN_MS)
      this.post({ jsonrpc: "2.0", id: TEARDOWN, method: "ui/resource-teardown", params: {} })
    })
  }

  async receive(data: unknown): Promise<void> {
    if (!isObject(data) || data.jsonrpc !== "2.0") return
    if (data.id === TEARDOWN && data.method === undefined) return this.tornDown?.()
    if (typeof data.method !== "string") return
    const params = isObject(data.params) ? data.params : {}
    const id = data.id
    if (typeof id !== "string" && typeof id !== "number") return this.notified(data.method, params)
    const { load } = this
    // A page that loaded again meanwhile did not ask, and may use the same id for something else.
    const reply = (message: Json) => load === this.load && this.post({ jsonrpc: "2.0", id, ...message })
    try {
      reply({ result: await this.answer(data.method, params) })
    } catch (e) {
      const code = e instanceof RpcError ? e.code : FAILED
      reply({ error: { code, message: e instanceof Error ? e.message : "Failed" } })
    }
  }

  private notify(method: string, params: Json) {
    this.post({ jsonrpc: "2.0", method, params })
  }

  private tellResult() {
    const { result } = this.app
    if (this.told || result === undefined) return
    this.told = true
    if (result) this.notify("ui/notifications/tool-result", result)
    else this.notify("ui/notifications/tool-cancelled", {})
  }

  private notified(method: string, { typing, height, key, value }: Json) {
    if (method === "ui/notifications/size-changed" && typeof height === "number") this.handlers.onSize?.(height)
    // Not of the spec: any other host takes no notice.
    if (method === "veynode/notifications/typing" && typeof typing === "boolean") this.handlers.onTyping?.(typing)
    if (method === "veynode/notifications/stored" && isTextOrNull(key) && isTextOrNull(value))
      this.handlers.onStored?.(key, value)
    if (method === "ui/notifications/initialized" && !this.ready) {
      this.ready = true
      this.told = false
      this.notify("ui/notifications/tool-input", { arguments: this.app.input })
      this.tellResult()
      if (Object.keys(this.missed).length > 0) this.contextChanged(this.missed)
      this.missed = {}
      this.handlers.onReady?.()
    }
  }

  private async answer(method: string, params: Json): Promise<unknown> {
    switch (method) {
      case "ping":
        return {}
      case "ui/initialize":
        // A reload shakes hands again.
        this.ready = false
        this.missed = {}
        return {
          protocolVersion: "2026-01-26",
          hostInfo: { name: "Veynode", version: "0.0.0" },
          hostCapabilities: {
            serverTools: {},
            serverResources: {},
            openLinks: {},
            updateModelContext: { text: {}, structuredContent: {} },
            message: { text: {} },
            sandbox: { permissions: this.handlers.given?.() ?? {} },
          },
          hostContext: { ...this.context(), ...toolInfoOf(this.app) },
        }
      case "ui/request-display-mode":
        // Else it stays as it is, and hears that.
        if (params.mode === "fullscreen" && this.handlers.onExpand?.()) return { mode: "fullscreen" }
        return { mode: this.context().displayMode }
      case "ui/update-model-context": {
        const { structuredContent } = params
        const text = [textOf(params.content), isObject(structuredContent) && JSON.stringify(structuredContent)]
          .filter(Boolean)
          .join("\n")
        this.handlers.onNote(text || null)
        return {}
      }
      case "ui/message": {
        const text = textOf(params.content).trim()
        if (!text) return { isError: true }
        this.handlers.onMessage(text)
        return {}
      }
      case "ui/open-link": {
        const url = typeof params.url === "string" ? URL.parse(params.url) : null
        if (!url || !/^https?:$/.test(url.protocol)) throw new RpcError(INVALID, "Only http and https addresses")
        this.handlers.onLink(url.href)
        return {}
      }
      case "tools/call":
        if (typeof params.name !== "string") throw new RpcError(INVALID, "Which tool?")
        return this.handlers.onCall(params.name, isObject(params.arguments) ? params.arguments : {})
      case "resources/read":
        if (typeof params.uri !== "string") throw new RpcError(INVALID, "Which resource?")
        return this.handlers.onRead(params.uri)
      // Not of the spec.
      case "veynode/edits": {
        if (typeof params.path !== "string") throw new RpcError(INVALID, "Which file?")
        const edits = this.handlers.onEdits?.(params.path)
        if (edits) return { edits: await edits }
        throw new RpcError(NOT_FOUND, `Not supported: ${method}`)
      }
      case "veynode/add-files": {
        const { onFiles } = this.handlers
        if (!onFiles) throw new RpcError(NOT_FOUND, `Not supported: ${method}`)
        const files = Array.isArray(params.files) ? params.files.flatMap(fileOf) : []
        if (files.length === 0) throw new RpcError(INVALID, "Which files?")
        onFiles(files)
        return {}
      }
      default:
        throw new RpcError(NOT_FOUND, `Not supported: ${method}`)
    }
  }
}

/** Which call an App is of: with it, one tells the agent which of several maps it speaks of. */
const toolInfoOf = ({ call, title }: ChatApp): Json =>
  // The spec wants a schema: this one says nothing of what the tool takes.
  call ? { toolInfo: { id: call.id, tool: { name: call.tool, title, inputSchema: { type: "object" } } } } : {}

function fileOf(said: unknown): GivenFile[] {
  if (!isObject(said) || typeof said.path !== "string") return []
  const { path, text, lines, diff } = said
  if (typeof text !== "string") return [{ path }]
  const [first, last] = Array.isArray(lines) ? (lines as unknown[]) : []
  const numbers = Number.isInteger(first) && Number.isInteger(last) && ([first, last] as [number, number])
  return [{ path, text, ...(numbers && { lines: numbers }), ...(diff === true && { diff }) }]
}

export const textOf = (content: unknown): string =>
  Array.isArray(content)
    ? content.flatMap((c) => (isObject(c) && typeof c.text === "string" ? [c.text] : [])).join("\n")
    : ""

class RpcError extends Error {
  constructor(
    readonly code: number,
    message: string,
  ) {
    super(message)
  }
}
