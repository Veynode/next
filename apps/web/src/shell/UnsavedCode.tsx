import { useMutation, useQueryClient } from "@tanstack/react-query"
import { Button } from "@veynode/ui"
import { useSetAtom } from "jotai"

import { nodeMutation } from "../data/queries"
import { accountQuery, newRecoveryCode, unsavedCode } from "./account"
import { Heading } from "./Heading"

/** For whoever left before they had their recovery code. `SignIn` then shows the new one. */
export function UnsavedCode({ email }: { email: string }) {
  const queries = useQueryClient()
  const setCode = useSetAtom(newRecoveryCode)
  const setUnsaved = useSetAtom(unsavedCode)
  const making = useMutation({
    ...nodeMutation("account/recovery_code"),
    onSuccess: ({ code }) => {
      setCode({ code, email })
      void queries.invalidateQueries(accountQuery)
    },
  })
  return (
    <div className="mx-auto flex w-full max-w-sm flex-col gap-4 py-4">
      <Heading title="Did you save your recovery code?">
        If you forget your password, only this code opens your account again. It cannot be shown a second time, but you
        can make a new one. The old one then stops working.
      </Heading>
      <div className="flex flex-col gap-1">
        <Button size="lg" busy={making.isPending} onClick={() => making.mutate({})}>
          Make a new code
        </Button>
        <Button variant="ghost" size="lg" disabled={making.isPending} onClick={() => setUnsaved(undefined)}>
          I saved it
        </Button>
      </div>
    </div>
  )
}
