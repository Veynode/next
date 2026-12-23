import { queryOptions } from "@tanstack/react-query"

import { node } from "../data/node"

/** The account this computer is signed in to, or this browser in the app of veynode.com. Another device may end that. */
export const accountQuery = queryOptions({
  queryKey: ["account"],
  queryFn: () => node.request("account/read", {}),
  refetchOnWindowFocus: true,
})
