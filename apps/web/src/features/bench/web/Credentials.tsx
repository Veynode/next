import { Button, Input } from "@veynode/ui"
import { useState } from "react"

import { Card } from "./Asks"
import type { SignIn } from "./in-page"
import type { Given } from "./page"

/** Said to the password managers, which would else offer nothing, or a new password. */
const quiet = { autoCapitalize: "none", autoCorrect: "off", spellCheck: false } as const

/**
 * Real fields for what a site wants to know, over a page that is only a picture here: the phone, or a password manager,
 * fills them in as in any browser. What is written goes to that site and is kept nowhere.
 */
export function Credentials({
  asks: { site, name: first, password: hasPassword, code: hasCode },
  hasKeys,
  onGive,
  onCancel,
  onLeave,
}: {
  asks: SignIn
  hasKeys: boolean
  onGive: (given: Given) => void
  onCancel: () => void
  /** The person would rather write in the page itself. */
  onLeave?: (() => void) | undefined
}) {
  const [name, setName] = useState(first ?? "")
  const [password, setPassword] = useState("")
  const [code, setCode] = useState("")
  const hasName = first !== undefined
  const title = `${hasCode ? "Code for" : "Sign in to"} ${site}`
  const isWritten = (!hasName || name !== "") && (!hasPassword || password !== "") && (!hasCode || code !== "")
  return (
    <Card label={title} onCancel={onCancel}>
      <form
        className="flex flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault()
          if (isWritten)
            onGive({ ...(hasName && { name }), ...(hasPassword && { password }), ...(hasCode && { code }) })
        }}
      >
        <h2 className="px-1 text-sm font-semibold wrap-anywhere">{title}</h2>
        {hasName && (
          <Input
            {...quiet}
            name="username"
            autoComplete="username"
            aria-label="Name or email"
            placeholder="Name or email"
            autoFocus={hasKeys && first === ""}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        )}
        {hasPassword && (
          <Input
            {...quiet}
            type="password"
            name="password"
            autoComplete="current-password"
            aria-label="Password"
            placeholder="Password"
            autoFocus={hasKeys && first !== ""}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        )}
        {hasCode && (
          <Input
            {...quiet}
            name="code"
            inputMode="numeric"
            autoComplete="one-time-code"
            aria-label="Code"
            placeholder="Code"
            autoFocus={hasKeys}
            value={code}
            onChange={(e) => setCode(e.target.value)}
          />
        )}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onLeave ?? onCancel}>
            {onLeave ? "Write in the page" : "Cancel"}
          </Button>
          <Button type="submit" disabled={!isWritten}>
            {hasPassword || hasCode ? "Sign in" : "Next"}
          </Button>
        </div>
      </form>
    </Card>
  )
}
