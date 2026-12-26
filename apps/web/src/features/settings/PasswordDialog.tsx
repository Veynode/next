import { useQuery } from "@tanstack/react-query"
import { passwordProblem } from "@veynode/link"
import type { OverlayComponent } from "@veynode/navigation/react"
import { Button, Checkbox, DialogDescription, DialogHeader, DialogTitle, shake, toast } from "@veynode/ui"
import { useRef, useState } from "react"

import { HOSTED } from "../../data/hosted"
import { accountQuery } from "../../shell/account"
import { PasswordField } from "../../shell/Labeled"
import { useShake } from "../../shell/use-shake"
import { useAccountChange } from "./InAccount"
import { passwordIn, Whose } from "../../shell/Whose"

/**
 * Changes the password of the account. The devices stay signed in, but for the other browsers if the person wants that. A
 * computer has the account's key, so there it also goes without the current password, and then every other device goes.
 */
export const PasswordDialog: OverlayComponent = ({ close }) => {
  const { email = "" } = useQuery(accountQuery).data ?? {}
  // Mostly it is changed because somebody else may know it.
  const [others, setOthers] = useState(true)
  const [isForgotten, setForgotten] = useState(false)
  const changing = useAccountChange("account/change_password", close)
  const setting = useAccountChange("account/set_password", close)
  const currentField = useShake(changing.error)
  const newField = useRef<HTMLInputElement>(null)
  const isBusy = changing.isPending || setting.isPending
  const change = async (form: HTMLFormElement) => {
    const password = passwordIn(form)
    const current = isForgotten ? undefined : passwordIn(form, "current")
    const problem = await passwordProblem(password, email).catch((error: Error) => error.message)
    if (problem === undefined)
      return current === undefined ? setting.mutate({ password }) : changing.mutate({ current, password, others })
    toast.error(problem)
    shake(newField.current!)
  }
  return (
    <>
      <DialogHeader>
        <DialogTitle>{isForgotten ? "Set a new password" : "Change password"}</DialogTitle>
        {isForgotten && (
          <DialogDescription>
            This computer is signed in, so it needs neither the old password nor your recovery code. Every other device
            is signed out, and signs in again with the new password.
          </DialogDescription>
        )}
      </DialogHeader>
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault()
          if (!isBusy) void change(e.currentTarget)
        }}
      >
        <Whose email={email} />
        {!isForgotten && (
          <PasswordField
            ref={currentField}
            label="Current password"
            name="current"
            autoComplete="current-password"
            enterKeyHint="next"
            required
            aside={
              !HOSTED && (
                <Button
                  variant="link"
                  className="p-0 [--control:20px]"
                  disabled={isBusy}
                  onClick={() => setForgotten(true)}
                >
                  Forgot password?
                </Button>
              )
            }
          />
        )}
        <PasswordField
          ref={newField}
          label="New password, at least 12 characters"
          autoComplete="new-password"
          enterKeyHint="done"
          required
        />
        {!isForgotten && (
          <label className="flex items-center gap-2.5 py-1 text-sm">
            <Checkbox checked={others} onCheckedChange={setOthers} />
            Sign out other browsers
          </label>
        )}
        <Button type="submit" size="lg" busy={isBusy}>
          {isForgotten ? "Set new password" : "Change password"}
        </Button>
      </form>
    </>
  )
}
