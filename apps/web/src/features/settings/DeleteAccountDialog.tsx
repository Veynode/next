import { useQuery } from "@tanstack/react-query"
import type { OverlayComponent } from "@veynode/navigation/react"
import { Button, DialogAnswers, DialogDescription, DialogHeader, DialogTitle, Spinner } from "@veynode/ui"

import { accountQuery } from "../../shell/account"
import { PasswordField } from "../../shell/Labeled"
import { useShake } from "../../shell/use-shake"
import { useAccountChange } from "./InAccount"
import { passwordIn, Whose } from "./Whose"

/** Deletes the account, with its password: a device that is signed in is not enough. */
export const DeleteAccountDialog: OverlayComponent = ({ close }) => {
  const { email = "" } = useQuery(accountQuery).data ?? {}
  const deleting = useAccountChange("account/delete", ({ mailed }) => {
    if (!mailed) close()
  })
  const field = useShake(deleting.error)
  if (deleting.data?.mailed)
    return (
      <DialogHeader className="pr-10">
        <DialogTitle className="leading-normal">Check your email</DialogTitle>
        <DialogDescription className="wrap-anywhere">
          Open the link that was sent to {email}, and the account is deleted. It works for an hour.
        </DialogDescription>
      </DialogHeader>
    )
  return (
    <form
      className="contents"
      onSubmit={(e) => {
        e.preventDefault()
        if (!deleting.isPending) deleting.mutate({ password: passwordIn(e.currentTarget) })
      }}
    >
      <DialogHeader>
        <DialogTitle className="leading-normal">Delete your account?</DialogTitle>
        <DialogDescription>
          All your devices are signed out. Your chats stay on your computers. This cannot be undone.
        </DialogDescription>
      </DialogHeader>
      <Whose email={email} />
      <PasswordField ref={field} autoComplete="current-password" enterKeyHint="done" required />
      <DialogAnswers>
        <Button type="submit" variant="destructive" size="lg" disabled={deleting.isPending}>
          {deleting.isPending && <Spinner />}
          Delete
        </Button>
      </DialogAnswers>
    </form>
  )
}
