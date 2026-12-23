import { queryOptions } from "@tanstack/react-query"

import { HOSTED } from "../../data/hosted"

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
