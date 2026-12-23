import { useMutation, useQueryClient } from "@tanstack/react-query"
import { Button, Input, Spinner } from "@veynode/ui"
import { useId, useState } from "react"

import { nodeMutation } from "../data/queries"
import { accountQuery } from "./account"
import { CodeForm } from "./CodeForm"
import { useShake } from "./use-shake"

/** The way into the person's account: their email, then the code that is mailed there. The first time makes one. */
export function SignIn() {
  const [email, setEmail] = useState("")
  /** Asked for again, it stays while the next code is sent, or cannot be. */
  const [sentTo, setSentTo] = useState<string>()
  const queries = useQueryClient()
  const sending = useMutation({ ...nodeMutation("account/code"), onSuccess: (_, to) => setSentTo(to.email) })
  const entering = useMutation({
    ...nodeMutation("account/sign_in"),
    onSuccess: () => queries.invalidateQueries(accountQuery),
  })
  const id = useId()
  const field = useShake(sending.error)
  const send = () => sending.mutate({ email: email.trim() })
  return (
    <div className="mx-auto flex w-full max-w-sm flex-col gap-4 py-4">
      {sentTo !== undefined ? (
        <CodeForm
          email={sentTo}
          action="Sign in"
          busy={entering.isPending || sending.isPending}
          error={entering.error}
          onCode={(code) => entering.mutate({ email: sentTo, code })}
          onResend={send}
          onAnother={() => {
            sending.reset()
            entering.reset()
            setSentTo(undefined)
          }}
        />
      ) : (
        <form
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault()
            if (email.trim() && !sending.isPending) send()
          }}
        >
          <div data-field="" className="flex flex-col gap-1.5">
            <label htmlFor={id} className="text-sm text-muted-foreground">
              Email
            </label>
            <Input
              ref={field}
              id={id}
              type="email"
              autoComplete="email"
              autoCapitalize="none"
              enterKeyHint="next"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>
          <Button type="submit" size="lg" disabled={!email.trim() || sending.isPending}>
            {sending.isPending && <Spinner />}
            Continue
          </Button>
          <p className="text-sm text-muted-foreground">
            We email you a code. An account lists your devices. Each computer asks you before a browser may control it.
          </p>
        </form>
      )}
    </div>
  )
}
