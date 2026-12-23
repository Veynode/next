import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import type { OverlayComponent } from "@veynode/navigation/react"
import { Button, DialogDescription, DialogHeader, DialogTitle, Input, Spinner } from "@veynode/ui"
import { useState } from "react"

import { accountQuery } from "../../shell/account"
import { Labeled, PasswordField } from "../../shell/Labeled"
import { addPasskeyQuery } from "./queries"
import { passwordIn, Whose } from "./Whose"

/** Adds a passkey of this browser, or of a phone beside it, to the account. */
export const PasskeyDialog: OverlayComponent = ({ close }) => {
  const { email = "", here, devices = [] } = useQuery(accountQuery).data ?? {}
  const { data: addPasskey } = useQuery(addPasskeyQuery)
  const queries = useQueryClient()
  // Until something is written it is called as this browser is.
  const [written, setWritten] = useState<string>()
  const name = written ?? devices.find(({ id }) => id === here)?.name ?? ""
  const adding = useMutation({
    mutationFn: async (passkey: { name: string; password: string }) => await addPasskey!(passkey),
    onSuccess: () => {
      void queries.invalidateQueries(accountQuery)
      close()
    },
  })
  const isReady = addPasskey && name.trim() !== "" && !adding.isPending
  const header = (
    <DialogHeader className="pr-10">
      <DialogTitle className="leading-normal">Add a passkey</DialogTitle>
      <DialogDescription>
        {addPasskey === null
          ? "This browser cannot make one here."
          : "It signs you in without your password, which is asked for once more now."}
      </DialogDescription>
    </DialogHeader>
  )
  if (addPasskey === null) return header
  return (
    <>
      {header}
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault()
          if (isReady) adding.mutate({ name: name.trim(), password: passwordIn(e.currentTarget) })
        }}
      >
        <Labeled label="Name">
          {(id) => (
            <Input
              id={id}
              name="passkey-name"
              autoComplete="off"
              maxLength={100}
              enterKeyHint="next"
              value={name}
              onChange={(e) => setWritten(e.target.value)}
            />
          )}
        </Labeled>
        <Whose email={email} />
        <PasswordField autoComplete="current-password" enterKeyHint="done" required />
        <Button type="submit" size="lg" disabled={!isReady}>
          {adding.isPending && <Spinner />}
          Add
        </Button>
      </form>
    </>
  )
}
