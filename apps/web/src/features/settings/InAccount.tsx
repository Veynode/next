import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import type { Method, MyAccount, Params, Results } from "@veynode/protocol"
import { Spinner } from "@veynode/ui"
import { TriangleAlertIcon, UserIcon } from "lucide-react"
import { useAtomValue } from "jotai"
import type { ReactNode } from "react"

import { node } from "../../data/node"
import { accountQuery, newRecoveryCode, unsavedCode } from "../../shell/account"
import { SignIn } from "../../shell/SignIn"
import { UnsavedCode } from "../../shell/UnsavedCode"
import { Row, Rows } from "./Rows"

/** What is only for who is signed in, or the way there. */
export function InAccount({ children }: { children: (account: MyAccount) => ReactNode }) {
  const { data: account, error, isFetchedAfterMount } = useQuery(accountQuery)
  // A new account may be known here before the person has its code.
  const isNew = useAtomValue(newRecoveryCode) !== undefined
  const isUnsaved = useAtomValue(unsavedCode) !== undefined
  // Somebody who has just signed in at the gate may come back to this page, which still knows of no account. Nothing to
  // do when it is done: the account is there then.
  if (isNew || (account === null && isFetchedAfterMount)) return <SignIn onDone={() => {}} />
  if (account) return isUnsaved ? <UnsavedCode email={account.email} /> : children(account)
  return (
    <Rows>
      <Row
        icon={error ? <TriangleAlertIcon /> : <UserIcon />}
        name="Account"
        value={!error && <Spinner className="size-3.5" />}
        problem={error ? "Not checked" : undefined}
        reason={error?.message}
      />
    </Rows>
  )
}

type OfAccount = Extract<Method, `account/${string}`>

/** Changes something of the account, which is then read again. */
export function useAccountChange<M extends OfAccount>(method: M, onDone?: (said: Results[M]) => void) {
  const queries = useQueryClient()
  return useMutation({
    mutationFn: (params: Params<M>) => node.request(method, params),
    onSuccess: (said) => {
      void queries.invalidateQueries(accountQuery)
      onDone?.(said)
    },
  })
}
