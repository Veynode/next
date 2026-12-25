import { useQuery } from "@tanstack/react-query"
import type { OverlayComponent } from "@veynode/navigation/react"
import { Button, DialogDescription, DialogHeader, DialogTitle } from "@veynode/ui"
import { useSetAtom } from "jotai"

import { accountQuery, newRecoveryCode } from "../../shell/account"
import { PasswordField } from "../../shell/Labeled"
import { useAccountChange } from "./InAccount"
import { passwordIn, Whose } from "../../shell/Whose"

/** Another recovery code, for whoever has lost the last one. */
export const RecoveryCodeDialog: OverlayComponent = ({ close }) => {
  const { email = "" } = useQuery(accountQuery).data ?? {}
  const setCode = useSetAtom(newRecoveryCode)
  // Not shown here: a tap beside the dialog would lose it, when the old one is good for nothing any more.
  const making = useAccountChange("account/recovery_code", ({ code }) => {
    close()
    setCode({ code, email })
  })
  return (
    <>
      <DialogHeader>
        <DialogTitle>Make a new recovery code?</DialogTitle>
        <DialogDescription>
          It opens your account if you forget the password, which is asked for once more now. The old one stops working.
        </DialogDescription>
      </DialogHeader>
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
          Make one
        </Button>
      </form>
    </>
  )
}
