import { useQuery } from "@tanstack/react-query"
import { passwordProblem } from "@veynode/link"
import type { OverlayComponent } from "@veynode/navigation/react"
import { Button, Checkbox, DialogHeader, DialogTitle, shake, Spinner, toast } from "@veynode/ui"
import { useRef, useState } from "react"

import { accountQuery } from "../../shell/account"
import { PasswordField } from "../../shell/Labeled"
import { useShake } from "../../shell/use-shake"
import { useAccountChange } from "./InAccount"
import { passwordIn, Whose } from "./Whose"

/** Changes the password of the account. The devices stay signed in, but for the other browsers if the person wants that. */
export const PasswordDialog: OverlayComponent = ({ close }) => {
  const { email = "" } = useQuery(accountQuery).data ?? {}
  // Mostly it is changed because somebody else may know it.
  const [others, setOthers] = useState(true)
  const changing = useAccountChange("account/change_password", close)
  const currentField = useShake(changing.error)
  const newField = useRef<HTMLInputElement>(null)
  const change = (current: string, password: string) => {
    const problem = passwordProblem(password, email)
    if (problem === undefined) return changing.mutate({ current, password, others })
    toast.error(problem)
    shake(newField.current!)
  }
  return (
    <>
      <DialogHeader className="pr-10">
        <DialogTitle className="leading-normal">Change password</DialogTitle>
      </DialogHeader>
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault()
          const form = e.currentTarget
          if (!changing.isPending) change(passwordIn(form, "current"), passwordIn(form))
        }}
      >
        <Whose email={email} />
        <PasswordField
          ref={currentField}
          label="Current password"
          name="current"
          autoComplete="current-password"
          enterKeyHint="next"
          required
        />
        <PasswordField
          ref={newField}
          label="New password, at least 12 characters"
          autoComplete="new-password"
          enterKeyHint="done"
          required
        />
        <label className="flex items-center gap-2.5 py-1 text-sm">
          <Checkbox checked={others} onCheckedChange={setOthers} />
          Sign out other browsers
        </label>
        <Button type="submit" size="lg" disabled={changing.isPending}>
          {changing.isPending && <Spinner />}
          Change password
        </Button>
      </form>
    </>
  )
}
