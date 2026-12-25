import { useQuery } from "@tanstack/react-query"
import { type Device, GATEWAY, type MyAccount } from "@veynode/protocol"
import { Button, DropdownMenuItem, Sticker } from "@veynode/ui"
import { GlobeIcon, KeyRoundIcon, PlusIcon, SmartphoneIcon, UserIcon } from "lucide-react"

import { useNodes } from "../../data/node"
import { useAppNavigator } from "../../navigation"
import { ComputerIcon } from "../../shell/ComputerIcon"
import { InAccount, useAccountChange } from "./InAccount"
import { addPasskeyQuery } from "./queries"
import { Row, RowActions, Rows, Section } from "./Rows"

/** The person's account and where they are signed in, or the way in. */
export const AccountView = () => <InAccount>{(account) => <SignedIn {...account} />}</InAccount>

function SignedIn({ email, gateway, devices, here, passkeys }: MyAccount) {
  const navigator = useAppNavigator()
  const leaving = useAccountChange("account/sign_out")
  return (
    <div className="flex flex-col gap-5">
      <Rows>
        <Row icon={<UserIcon />} name={email} detail={gateway !== GATEWAY && gateway.replace(/^https?:\/\//, "")}>
          <RowActions of={email}>
            <DropdownMenuItem onClick={() => navigator.openOverlay("password")}>Change password</DropdownMenuItem>
            <DropdownMenuItem onClick={() => navigator.openOverlay("recovery-code")}>
              New recovery code
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => leaving.mutate({})}>Sign out</DropdownMenuItem>
            <DropdownMenuItem variant="destructive" onClick={() => navigator.openOverlay("delete-account")}>
              Delete account
            </DropdownMenuItem>
          </RowActions>
        </Row>
      </Rows>
      <Section
        name="Devices"
        action={
          <Button
            variant="ghost"
            size="icon"
            aria-label="Add your phone"
            title="Add your phone"
            onClick={() => navigator.openOverlay("phone")}
          >
            <SmartphoneIcon />
          </Button>
        }
      >
        <Rows>
          {devices.map((device) => (
            <DeviceRow key={device.id} device={device} isThis={device.id === here} />
          ))}
        </Rows>
      </Section>
      <Passkeys passkeys={passkeys} />
    </div>
  )
}

function DeviceRow({ device, isThis }: { device: Device; isThis: boolean }) {
  const { places } = useNodes()
  const navigator = useAppNavigator()
  const isBrowser = device.kind === "browser"
  // As it is called and looks elsewhere.
  const place = places.find(({ id }) => id === (isThis ? undefined : device.id))
  const name = place?.name ?? device.name
  return (
    <Row
      icon={
        place ? (
          <ComputerIcon place={place} size="row" />
        ) : isBrowser ? (
          <GlobeIcon />
        ) : (
          <Sticker kind="monitor" size="row" />
        )
      }
      name={name}
      detail={
        isThis && isBrowser ? "This browser" : place?.isHere ? "This computer" : `Last seen ${dayOf(device.seen)}`
      }
    >
      {!isThis && (
        <RowActions of={name}>
          <DropdownMenuItem
            variant="destructive"
            onClick={() => navigator.openOverlay("remove-device", { param: device.id })}
          >
            Remove
          </DropdownMenuItem>
        </RowActions>
      )}
    </Row>
  )
}

function Passkeys({ passkeys }: Pick<MyAccount, "passkeys">) {
  const navigator = useAppNavigator()
  const canAdd = !!useQuery(addPasskeyQuery).data
  const removing = useAccountChange("account/remove_passkey")
  if (!canAdd && passkeys.length === 0) return null
  return (
    <Section
      name="Passkeys"
      action={
        canAdd && (
          <Button
            variant="ghost"
            size="icon"
            aria-label="Add a passkey"
            title="Add a passkey"
            onClick={() => navigator.openOverlay("passkey")}
          >
            <PlusIcon />
          </Button>
        )
      }
    >
      {passkeys.length === 0 ? (
        <p className="px-3 text-sm text-muted-foreground">No passkeys</p>
      ) : (
        <Rows>
          {passkeys.map(({ id, name, made }) => (
            <Row key={id} icon={<KeyRoundIcon />} name={name} detail={`Added ${dayOf(made)}`}>
              <RowActions of={name}>
                <DropdownMenuItem variant="destructive" onClick={() => removing.mutate({ id })}>
                  Remove
                </DropdownMenuItem>
              </RowActions>
            </Row>
          ))}
        </Rows>
      )}
    </Section>
  )
}

const dateOf = (at: number) => new Date(at).toLocaleDateString("en", { month: "short", day: "numeric" })
const dayOf = (at: number) => (dateOf(at) === dateOf(Date.now()) ? "today" : dateOf(at))
