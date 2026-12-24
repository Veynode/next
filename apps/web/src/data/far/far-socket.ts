import { KEEPS_ICONS } from "@veynode/protocol"

import type { PageSocket } from "../link"
import { call } from "./call"

/** Plays the node of another computer of the account: what a page of its own has from it, over the relay. */
export function playFar(socket: PageSocket, computerId: string): void {
  if (socket.isClosed) return
  const end = call(computerId, {
    ready: (connection) => {
      // As the node reads it: from no other node, and for no page of one.
      const stream = connection.open(`//${KEEPS_ICONS}`)
      stream.onMessage = (data) => socket.hear(data)
      stream.onClose = () => end()
      socket.send = (data) => stream.send(data)
    },
    aside: (stream) => (stream.onMessage = (data) => socket.hear(data)),
    closed: (code) => socket.lose(code),
  })
  socket.close = end
}
