import { queryOptions, useQuery } from "@tanstack/react-query"
import { atom, getDefaultStore } from "jotai"

import { node } from "../data/node"
import { savedAtom } from "./use-saved"

/**
 * The email of the account whose recovery code was made here, until the person says that they have it. The code itself is
 * never kept: so when the page was closed too soon, only another one helps (`UnsavedCode`). Not in other tabs, where it
 * would come up while the first still shows the code.
 */
export const unsavedCode = savedAtom("unsaved-code", (saved) => (typeof saved === "string" ? saved : undefined))

const madeCode = atom<string>()

/**
 * A recovery code that was just made, until the person has it. It is shown only once: so until then the pages know of no
 * account, and what shows the code stays.
 */
export const newRecoveryCode = atom(
  (get) => get(madeCode),
  (_get, set, made: { code: string; email: string } | undefined) => {
    set(madeCode, made?.code)
    set(unsavedCode, made?.email)
  },
)

/** Said of a computer that the others can use, and that can use none of them. */
export const ONLY_CONTROLLED = "Only controlled"

/** The account this computer is signed in to, or this browser on a page of a gateway. Another device may end that. */
export const accountQuery = queryOptions({
  queryKey: ["account"],
  queryFn: async () => {
    const store = getDefaultStore()
    if (store.get(newRecoveryCode) !== undefined) return null
    const account = await node.request("account/read", {})
    // It was of another account. One may also have been made while this was asked.
    const unsaved = store.get(newRecoveryCode) === undefined ? store.get(unsavedCode) : undefined
    if (account && unsaved !== undefined && unsaved.toLowerCase() !== account.email.toLowerCase())
      store.set(unsavedCode, undefined)
    return account
  },
  refetchOnWindowFocus: true,
})

/** Whether this computer is only controlled. The gateway is not asked again for that. */
export const useOnlyControlled = (): boolean =>
  useQuery({ ...accountQuery, staleTime: Infinity, refetchOnWindowFocus: false }).data?.controlled === true
