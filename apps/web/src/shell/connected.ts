import { Disconnected } from "../data/link"
import type { NodeStore } from "../data/node"
import { tell } from "./tell"

/** Until the node is there again. */
export function reconnected(there: NodeStore): Promise<void> {
  const { promise, resolve } = Promise.withResolvers<void>()
  const look = () => {
    if (there.view().status === "online") resolve()
  }
  const leave = there.subscribe(look)
  look()
  return promise.finally(leave)
}

/** Whether the node can hear of it now; if not, the person is told. Asked before what shows at once and is sent after. */
export function connected(there: NodeStore): boolean {
  if (there.view().status === "online") return true
  tell(new Disconnected())
  return false
}
