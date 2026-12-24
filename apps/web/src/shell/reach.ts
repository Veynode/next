import { loadAnew } from "../data/new-page"
import { node } from "../data/node"
import { type Place, tooOld } from "../data/nodes"
import { useAppNavigator } from "../navigation"

/** Without a name it is the computer the page comes from. */
type Reached = Pick<Place, "reach" | "view"> & Partial<Pick<Place, "name" | "isHere">>

/**
 * What is said of a connection that went, or that is of no use as one of the two is too old for the other. Nothing in
 * the first moment, in which most are back.
 */
export function newsOf({ name, isHere, reach, view }: Reached, isAll = false): string | undefined {
  const old = tooOld(view)
  const isNamed = !isHere && !isAll && !!name
  if (old === "page") return "This page is too old"
  if (old === "computer") return isNamed ? `${name} is too old for this page` : "Too old for this page"
  if (reach === "there" || reach === "lapse") return undefined
  const to = isNamed ? ` to ${name}` : ""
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
function tryNow(there: Place["node"]): void {
  node.hurry(true)
  if (there !== node) there.hurry(true)
}

/** What the person can do about it: the word on its button, and what that does. */
export function useWayBack({ reach, view, node: there }: Pick<Place, "reach" | "view" | "node">) {
  const navigator = useAppNavigator()
  const old = tooOld(view)
  if (old === "page") return { label: "Reload", act: loadAnew }
  if (old === "computer") return { label: "Update", act: () => navigator.openOverlay("update") }
  return reach === "away" && view.status !== "locked" ? { label: "Try now", act: () => tryNow(there) } : undefined
}
