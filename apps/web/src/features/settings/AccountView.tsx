import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import type { Device, MyAccount } from "@veynode/protocol"
import { DropdownMenuItem, Spinner, Sticker } from "@veynode/ui"
import { GlobeIcon, TriangleAlertIcon, UserIcon } from "lucide-react"

import { HOSTED } from "../../data/hosted"
import { useNodes } from "../../data/node"
import { nodeMutation } from "../../data/queries"
import { useAppNavigator } from "../../navigation"
import { accountQuery } from "../../shell/account"
import { ComputerIcon } from "../../shell/ComputerIcon"
import { SignIn } from "../../shell/SignIn"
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
              icon={
                place ? (
                  <ComputerIcon place={place} size={28} />
                ) : device.kind === "browser" ? (
                  <GlobeIcon className="size-5" />
                ) : (
                  <Sticker kind="monitor" size={28} />
                )
              }
              name={name}
              value={HOSTED && device.id === here ? "This browser" : place?.isHere ? "This computer" : lastSeen(device)}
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
