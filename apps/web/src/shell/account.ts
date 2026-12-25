import { queryOptions, useQuery } from "@tanstack/react-query"
import { atom, getDefaultStore } from "jotai"

import { node } from "../data/node"

/**
 * A recovery code that was just made, until the person has it. It is shown only once: so until then the pages know of no
 * account, and what shows the code stays.
 */
export const newRecoveryCode = atom<string>()

/** Said of a computer that the others can use, and that can use none of them. */
export const ONLY_CONTROLLED = "Only controlled"

/** The account this computer is signed in to, or this browser on a page of a gateway. Another device may end that. */
export const accountQuery = queryOptions({
  queryKey: ["account"],
  queryFn: async () =>
    getDefaultStore().get(newRecoveryCode) === undefined ? await node.request("account/read", {}) : null,
  refetchOnWindowFocus: true,
})

/** Whether this computer is only controlled. The gateway is not asked again for that. */
export const useOnlyControlled = (): boolean =>
  useQuery({ ...accountQuery, staleTime: Infinity, refetchOnWindowFocus: false }).data?.controlled === true
