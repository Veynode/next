import { queryOptions } from "@tanstack/react-query"

import { type Place, placeKey } from "../../data/nodes"

/** The agents there could be on that computer. The person may install one or sign in elsewhere, and come back. */
export const agentsQuery = (place: Place) =>
  queryOptions({
    queryKey: ["agents", placeKey(place)],
    queryFn: () => place.node.readAgents(),
    refetchOnWindowFocus: true,
  })
