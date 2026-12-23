import { Connection, relayed, relayPath, type Stream, type Wire } from "@veynode/link"
import { RelayEnd, WEB_SERVICE } from "@veynode/protocol"

import { account, SERVICE_AT } from "./account"
import { browserName } from "./browser-name"
import { kept } from "./kept"

/** The relay waits ten seconds for the computer. A network that swallows everything says nothing for minutes. */
const PATIENCE_MS = 20_000
/** The computer is heard every 15 seconds. */
const QUIET_MS = 30_000

type Call = {
  ready: (connection: Connection) => void
  /** The computer has something long to say. */
  aside?: (stream: Stream) => void
  /** Once, also when it could not begin, or was ended here. `code`: `RelayEnd`, if the relay closed it. */
  closed: (code?: number) => void
}

/** Calls a computer of the account through the relay. What is said is encrypted from here to there. Returns what ends it. */
export function call(computerId: string, on: Call): () => void {
  let socket: WebSocket | undefined
  let connection: Connection | undefined
  let code: number | undefined
  let heardAt = Date.now()
  let isOver = false
  const end = () => {
    if (isOver) return
    isOver = true
    clearTimeout(late)
    removeEventListener("visibilitychange", look, true)
    connection?.close()
    socket?.close()
    // Also when this device's clock is wrong. So the account says whether it is.
    if (code === RelayEnd.signedOut) account.read().catch(() => {})
    on.closed(code)
  }
  // A phone stops a page that nobody looks at, and nobody tells it then that a connection has gone. It ends before the
  // link is told to hurry (node.ts), which listens further in.
  const look = () => {
    if (document.visibilityState === "visible" && Date.now() - heardAt > QUIET_MS) end()
  }
  addEventListener("visibilitychange", look, true)
  const late = setTimeout(end, PATIENCE_MS)

  const begin = async () => {
    const identity = await kept.identity()
    const path = await relayPath(WEB_SERVICE, identity, { to: computerId })
    if (isOver) return
    socket = new WebSocket(SERVICE_AT.replace(/^http/, "ws") + path)
    socket.binaryType = "arraybuffer"
    const { wire, hear } = relayed(socket as Wire)
    socket.onopen = () => {
      clearTimeout(late)
      connection = Connection.start(
        wire,
        identity,
        computerId,
        { name: browserName(navigator), addresses: [] },
        {
          ready: () => {
            on.ready(connection!)
            return true
          },
          stream: (stream) => (on.aside ? on.aside(stream) : stream.close()),
          forgotten: () => kept.forget(computerId),
          closed: end,
        },
      )
    }
    socket.onmessage = ({ data }: MessageEvent<string | ArrayBuffer>) => {
      heardAt = Date.now()
      const heard = hear(typeof data === "string" ? data : new Uint8Array(data))
      if (heard !== undefined) connection?.hear(heard)
    }
    socket.onclose = (event) => {
      code = event.code
      // What came before that is still heard, such as that this browser is not known there any more.
      if (connection) connection.ended()
      else end()
    }
  }
  begin().catch(end)
  return end
}
