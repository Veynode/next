import { queryOptions } from "@tanstack/react-query"

import { node } from "../../data/node"
import { type Place, placeKey } from "../../data/nodes"

/** The account this computer is signed in to. Another device may have signed it out. */
export const accountQuery = queryOptions({
  queryKey: ["account"],
  queryFn: () => node.request("account/read", {}),
  refetchOnWindowFocus: true,
})

/** The agents there could be on that computer. The person may install one or sign in elsewhere, and come back. */
export const agentsQuery = (place: Place) =>
  queryOptions({
    queryKey: ["agents", placeKey(place)],
    queryFn: () => place.node.readAgents(),
    refetchOnWindowFocus: true,
  })
