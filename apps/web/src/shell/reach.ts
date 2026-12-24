import { node } from "../data/node"
import type { Place } from "../data/nodes"

type Reached = Pick<Place, "name" | "isHere" | "reach">

/** What is said of a connection that went. Nothing in the first moment, in which most are back. */
export function newsOf({ name, isHere, reach }: Reached, isAll = false): string | undefined {
  if (reach === "there" || reach === "lapse") return undefined
  const to = isHere || isAll || name === "" ? "" : ` to ${name}`
  return reach === "reconnecting" ? `Reconnecting${to}` : `Not connected${to}`
}

/** The same in a list of computers, where each has a word. */
export const stateOf = (place: Place): string =>
  newsOf(place, true) ??
  (place.isHere
    ? "This computer"
    : place.view.status === "online" || place.reach === "lapse"
      ? "Connected"
      : "Not connected")

/** Does not wait for the next try. The way to another computer may lead over the one this page comes from. */
export function tryNow(place: Place | undefined): void {
  node.hurry(true)
  if (place && place.node !== node) place.node.hurry(true)
}
