import { Disconnected } from "../data/link"
import { node } from "../data/node"
import { tell } from "./tell"

/** Whether the node can hear of it now; if not, the person is told. Asked before what shows at once and is sent after. */
export function connected(there = node): boolean {
  if (there.view().status === "online") return true
  tell(new Disconnected())
  return false
}
