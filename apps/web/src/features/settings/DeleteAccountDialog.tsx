import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import type { OverlayComponent } from "@veynode/navigation/react"
import { Button, DialogDescription, DialogHeader, DialogTitle, Spinner } from "@veynode/ui"
import { useState } from "react"

import { nodeMutation } from "../../data/queries"
import { accountQuery } from "../../shell/account"
import { CodeForm } from "../../shell/CodeForm"

/** Deletes the account, with a code of its own: a computer that is signed in is not enough. */
export const DeleteAccountDialog: OverlayComponent = ({ close }) => {
  const email = useQuery(accountQuery).data?.email
  const queries = useQueryClient()
  const [isSent, setIsSent] = useState(false)
  const sending = useMutation({ ...nodeMutation("account/code"), onSuccess: () => setIsSent(true) })
  const deleting = useMutation({
    ...nodeMutation("account/delete"),
    onSuccess: () => {
      void queries.invalidateQueries(accountQuery)
      close()
    },
  })
  const send = () => email !== undefined && sending.mutate({ email })
  return (
    <>
      <DialogHeader className="pr-10">
        <DialogTitle className="leading-normal">Delete account</DialogTitle>
        <DialogDescription>
          All your devices are signed out. Your chats stay on your computers. This cannot be undone.
        </DialogDescription>
      </DialogHeader>
      {email !== undefined && isSent ? (
        <CodeForm
          email={email}
          action="Delete account"
          isDangerous
          busy={deleting.isPending || sending.isPending}
          error={deleting.error}
          onCode={(code) => deleting.mutate({ code })}
          onResend={send}
        />
      ) : (
        <div className="flex flex-col gap-4">
          <Button size="lg" disabled={email === undefined || sending.isPending} onClick={send}>
            {sending.isPending && <Spinner />}
            Email me a code
          </Button>
        </div>
      )}
    </>
  )
}
