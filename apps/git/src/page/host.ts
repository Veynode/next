/** The page's side of an MCP App (spec 2026-01-26): JSON-RPC with whoever shows it, over `postMessage`. */

type Json = Record<string, unknown>
type ToolResult = { content?: { type: string; text?: string }[]; structuredContent?: unknown; isError?: boolean }

export type HostListener = {
  /** What the App was opened with. */
  onInput: (input: Json) => void
  /** What the host says of itself: at first all of it, later what has changed. */
  onContext: (context: Json) => void
}

let last = 0
const waiting = new Map<number, { resolve: (result: unknown) => void; reject: (error: Error) => void }>()

// Whoever holds the frame gets it, and nobody else can: the App has no address of theirs.
const post = (message: Json) => parent.postMessage({ jsonrpc: "2.0", ...message }, "*")

export const request = (method: string, params: Json) =>
  new Promise<unknown>((resolve, reject) => {
    waiting.set(++last, { resolve, reject })
    post({ id: last, method, params })
  })

export const notify = (method: string, params: Json) => post({ method, params })

/** Calls a tool of the App's own server. What went wrong is for the person to read. */
export async function call<Result>(name: string, args: Json): Promise<Result> {
  const {
    content = [],
    structuredContent,
    isError,
  } = (await request("tools/call", {
    name,
    arguments: args,
  })) as ToolResult
  if (isError) throw new Error(content.map(({ text = "" }) => text).join("\n") || "It did not work")
  return structuredContent as Result
}

/** The grammars of a language, from the App's own server. */
export async function language<Grammar>(name: string): Promise<Grammar[]> {
  const { contents } = (await request("resources/read", { uri: `ui://git/language/${name}` })) as {
    contents: { text: string }[]
  }
  return JSON.parse(contents[0]!.text) as Grammar[]
}

export async function connect({ onInput, onContext }: HostListener): Promise<void> {
  addEventListener("message", ({ source, data }: MessageEvent<Json>) => {
    if (source !== parent || data?.jsonrpc !== "2.0") return
    const params = (data.params ?? {}) as Json
    if (data.method === undefined) {
      const one = waiting.get(data.id as number)
      waiting.delete(data.id as number)
      if (data.error) one?.reject(new Error(String((data.error as Json).message)))
      else one?.resolve(data.result)
    } else if (data.method === "ui/notifications/tool-input") onInput((params.arguments ?? {}) as Json)
    else if (data.method === "ui/notifications/host-context-changed") onContext(params)
    // Nothing to put away: what is written is kept as it is written.
    else if (data.id !== undefined) post({ id: data.id, result: {} })
  })
  const { hostContext = {} } = (await request("ui/initialize", {
    protocolVersion: "2026-01-26",
    appInfo: { name: "Git", version: "0.0.0" },
    appCapabilities: { availableDisplayModes: ["fullscreen"] },
  })) as { hostContext?: Json }
  onContext(hostContext)
  notify("ui/notifications/initialized", {})
}
