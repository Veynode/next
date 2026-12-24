import { queryOptions } from "@tanstack/react-query"
import type { Results } from "@veynode/protocol"

import { HOSTED } from "../../data/hosted"
import type { Place } from "../../data/nodes"

/** What makes a passkey, where one can be made: it belongs to an address, so only on a page of the gateway. */
export const addPasskeyQuery = queryOptions({
  queryKey: ["add-passkey"],
  queryFn: async () => {
    if (!HOSTED) return null
    const { addPasskey, hasPasskeys } = await import("../../data/far/passkeys")
    return hasPasskeys() ? addPasskey : null
  },
  staleTime: Infinity,
})

/** The first version that answers this. */
const SITES_SINCE = 34

/** The sites that may know who the person is, in the browser of a computer. It may have to start for that. */
export const sitesQuery = (place: Place) =>
  queryOptions({
    queryKey: ["web-sites", place.id],
    queryFn: (): Promise<Results["web/sites"]> => place.node.request("web/sites", {}),
    enabled: place.view.protocol >= SITES_SINCE,
  })
