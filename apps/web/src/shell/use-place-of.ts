import { useNode, useNodes } from "../data/node"
import { type Place, placeKey } from "../data/nodes"

/** The computer of this key, and what to say while it, or something of its own, is not there. */
export function usePlaceOf(key: string | undefined): { place: Place | undefined; missing: string } {
  const own = useNode()
  const place = useNodes().places.find((one) => placeKey(one) === key)
  // The others are only known once this one is connected.
  const { status } = place?.view ?? own
  const missing =
    status === "online"
      ? "This computer is not in Settings any more"
      : status === "connecting"
        ? "Connecting"
        : "Not connected"
  return { place, missing }
}
