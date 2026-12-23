import { queryOptions } from "@tanstack/react-query"
import { atom, getDefaultStore } from "jotai"

import { node } from "../data/node"

/**
 * A recovery code that was just made, until the person has it. It is shown only once: so until then the pages know of no
 * account, and what shows the code stays.
 */
export const newRecoveryCode = atom<string>()

/** The account this computer is signed in to, or this browser on a page of a gateway. Another device may end that. */
export const accountQuery = queryOptions({
  queryKey: ["account"],
  queryFn: async () =>
    getDefaultStore().get(newRecoveryCode) === undefined ? await node.request("account/read", {}) : null,
  refetchOnWindowFocus: true,
})
