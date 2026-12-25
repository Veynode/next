import { useMutation, useQueryClient } from "@tanstack/react-query"
import { Button } from "@veynode/ui"
import { useSetAtom } from "jotai"

import { nodeMutation } from "../data/queries"
import { accountQuery, newRecoveryCode, unsavedCode } from "./account"
import { Heading } from "./Heading"
import { PasswordField } from "./Labeled"
import { passwordIn, Whose } from "./Whose"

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
        can make a new one with your password. The old one then stops working.
      </Heading>
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault()
          if (!making.isPending) making.mutate({ password: passwordIn(e.currentTarget) })
        }}
      >
        <Whose email={email} />
        <PasswordField autoComplete="current-password" enterKeyHint="done" required />
        <Button type="submit" size="lg" busy={making.isPending}>
          Make a new code
        </Button>
        <Button variant="ghost" size="lg" disabled={making.isPending} onClick={() => setUnsaved(undefined)}>
          I saved it
        </Button>
      </form>
    </div>
  )
}
