import { passwordChecks } from "@veynode/link"
import { CircleCheckIcon, CircleIcon } from "lucide-react"
import { type ComponentProps, type Ref, useEffect, useState } from "react"

import { PasswordField } from "./Labeled"

const NONE = { isLong: false, isWithoutEmail: false, isHardToGuess: false }
const ASKED = [
  ["isLong", "At least 12 characters"],
  ["isWithoutEmail", "Without your email"],
  ["isHardToGuess", "Not easy to guess"],
] as const

type NewPasswordProps = Pick<ComponentProps<typeof PasswordField>, "enterKeyHint"> & {
  ref: Ref<HTMLInputElement>
  label: string
  email: string | undefined
}

/** The field for a password that is to be chosen, and what of it is good already. What is missing is no error yet. */
export function NewPassword({ ref, label, email = "", ...props }: NewPasswordProps) {
  const [password, setPassword] = useState("")
  const [met, setMet] = useState(NONE)
  useEffect(() => {
    let isOld = false
    // Without the list of common ones it is only looked at when the form is sent.
    passwordChecks(password, email).then(
      (now) => !isOld && setMet(now),
      () => {},
    )
    return () => void (isOld = true)
  }, [password, email])
  return (
    <div className="flex flex-col gap-2.5">
      <PasswordField
        ref={ref}
        label={label}
        autoComplete="new-password"
        required
        minLength={12}
        {...props}
        onChange={(e) => setPassword(e.target.value)}
      />
      <ul className="flex flex-col gap-1 text-sm">
        {ASKED.map(([what, text]) => (
          <li key={what} className={`flex items-center gap-2 ${met[what] ? "" : "text-muted-foreground"}`}>
            {met[what] ? (
              <CircleCheckIcon className="size-4 text-primary" aria-label="Done" />
            ) : (
              <CircleIcon className="size-4 opacity-50" aria-label="Missing" />
            )}
            {text}
          </li>
        ))}
      </ul>
      <p className="text-sm text-muted-foreground">It also encrypts your data, so nobody can look it up for you.</p>
    </div>
  )
}
