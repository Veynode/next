import { useQuery } from "@tanstack/react-query"
import type { OverlayComponent } from "@veynode/navigation/react"
import { Button, DialogAnswers, DialogDescription, DialogHeader, DialogTitle } from "@veynode/ui"
import { useSetAtom } from "jotai"

import { accountQuery, newRecoveryCode } from "../../shell/account"
import { useAccountChange } from "./InAccount"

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
          It opens your account if you forget the password. The old one stops working.
        </DialogDescription>
      </DialogHeader>
      <DialogAnswers>
        <Button size="lg" busy={making.isPending} onClick={() => making.mutate({})}>
          Make one
        </Button>
      </DialogAnswers>
    </>
  )
}
