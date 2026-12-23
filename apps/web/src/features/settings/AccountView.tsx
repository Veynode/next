import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import type { Device, MyAccount } from "@veynode/protocol"
import { Button, DropdownMenuItem, Input, Spinner, Sticker } from "@veynode/ui"
import { TriangleAlertIcon, UserIcon } from "lucide-react"
import { useId, useState } from "react"

import { useNodes } from "../../data/node"
import { nodeMutation } from "../../data/queries"
import { useAppNavigator } from "../../navigation"
import { ComputerIcon } from "../../shell/ComputerIcon"
import { useShake } from "../../shell/use-shake"
import { CodeForm } from "./CodeForm"
import { accountQuery } from "./queries"
import { Row, RowActions, Rows } from "./Rows"

const DAY_MS = 86_400_000

/** The person's account and where they are signed in, or the way in. */
export function AccountView() {
  const { data: account, error } = useQuery(accountQuery)
  if (account) return <SignedIn {...account} />
  if (account === null) return <SignIn />
  return (
    <Rows>
      <Row
        icon={error ? <TriangleAlertIcon className="size-5" /> : <UserIcon className="size-5" />}
        name="Account"
        value={!error && <Spinner className="size-3.5" />}
        problem={error ? "Not checked" : undefined}
        reason={error?.message}
      />
    </Rows>
  )
}

function SignedIn({ email, devices, here }: MyAccount) {
  const { places } = useNodes()
  const navigator = useAppNavigator()
  const queries = useQueryClient()
  const onSuccess = () => queries.invalidateQueries(accountQuery)
  const leaving = useMutation({ ...nodeMutation("account/sign_out"), onSuccess })
  const removing = useMutation({ ...nodeMutation("account/remove_device"), onSuccess })
  return (
    <div className="flex flex-col gap-4">
      <Rows>
        <Row icon={<UserIcon className="size-5" />} name={email}>
          <RowActions of={email}>
            <DropdownMenuItem onClick={() => leaving.mutate({})}>Sign out</DropdownMenuItem>
            <DropdownMenuItem variant="destructive" onClick={() => navigator.openOverlay("delete-account")}>
              Delete account
            </DropdownMenuItem>
          </RowActions>
        </Row>
      </Rows>
      <Rows>
        {devices.map((device) => {
          // As it is called and looks elsewhere, if this computer knows it.
          const place = places.find(({ id }) => id === (device.id === here ? undefined : device.id))
          const name = place?.name ?? device.name
          return (
            <Row
              key={device.id}
              icon={place ? <ComputerIcon place={place} size={28} /> : <Sticker kind="monitor" size={28} />}
              name={name}
              value={place?.isHere ? "This computer" : lastSeen(device)}
            >
              {device.id !== here && (
                <RowActions of={name}>
                  <DropdownMenuItem variant="destructive" onClick={() => removing.mutate({ id: device.id })}>
                    Sign out
                  </DropdownMenuItem>
                </RowActions>
              )}
            </Row>
          )
        })}
      </Rows>
    </div>
  )
}

/** Only of one that has not been there for a day. */
const lastSeen = ({ seen }: Device) =>
  Date.now() - seen > DAY_MS &&
  `Last seen ${new Date(seen).toLocaleDateString("en", { month: "short", day: "numeric" })}`

function SignIn() {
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
            We email you a code. An account lists your devices, and lets nobody control them.
          </p>
        </form>
      )}
    </div>
  )
}
