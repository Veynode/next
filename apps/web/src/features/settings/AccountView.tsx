import { useQuery } from "@tanstack/react-query"
import { currentGateway, type Device, GATEWAY, type MyAccount } from "@veynode/protocol"
import { Button, DropdownMenuItem, Sticker, dateOf } from "@veynode/ui"
import { GlobeIcon, KeyRoundIcon, PlusIcon, SmartphoneIcon, UserIcon } from "lucide-react"

import { HOSTED } from "../../data/hosted"
import { useNodes } from "../../data/node"
import { useAppNavigator } from "../../navigation"
import { ONLY_CONTROLLED } from "../../shell/account"
import { ComputerIcon } from "../../shell/ComputerIcon"
import { InAccount, useAccountChange } from "./InAccount"
import { addPasskeyQuery } from "./queries"
import { Row, RowActions, Rows, Section } from "./Rows"

/** The person's account and where they are signed in, or the way in. */
export const AccountView = () => (
  <InAccount>{(account) => (account.controlled ? <Controlled {...account} /> : <SignedIn {...account} />)}</InAccount>
)

const gatewayOf = (gateway: string) => currentGateway(gateway) !== GATEWAY && gateway.replace(/^https?:\/\//, "")

/** What is left on a computer that is only controlled: the rest needs a device that may use the others. */
function Controlled({ email, gateway }: MyAccount) {
  const leaving = useAccountChange("account/sign_out")
  return (
    <div className="flex flex-col gap-1.5">
      <Rows>
        <Row icon={<UserIcon />} name={email} detail={gatewayOf(gateway)}>
          <RowActions of={email}>
            <DropdownMenuItem onClick={() => leaving.mutate({})}>Sign out</DropdownMenuItem>
          </RowActions>
        </Row>
      </Rows>
      <p className="px-3 text-sm text-muted-foreground">
        This computer is only controlled: your other devices use it, and it can use none of them. Change the account on
        one of those.
      </p>
    </div>
  )
}

function SignedIn({ email, gateway, devices, here, passkeys }: MyAccount) {
  const navigator = useAppNavigator()
  const leaving = useAccountChange("account/sign_out")
  const leave = () => {
    leaving.mutate({})
    // The gate takes the place of every page, and whoever signs in there again begins with the chats. Not once it is
    // done: that waits for the gateway, and they may be in again by then.
    if (HOSTED) navigator.reset("/")
  }
  return (
    <div className="flex flex-col gap-5">
      <Rows>
        <Row icon={<UserIcon />} name={email} detail={gatewayOf(gateway)}>
          <RowActions of={email}>
            <DropdownMenuItem onClick={() => navigator.openOverlay("password")}>Change password</DropdownMenuItem>
            <DropdownMenuItem onClick={() => navigator.openOverlay("recovery-code")}>
              New recovery code
            </DropdownMenuItem>
            <DropdownMenuItem onClick={leave}>Sign out</DropdownMenuItem>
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
      detail={[
        isThis && isBrowser ? "This browser" : place?.isHere ? "This computer" : `Last seen ${dayOf(device.seen)}`,
        ...(device.controlled ? [ONLY_CONTROLLED] : []),
      ].join(" · ")}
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

const dayOf = (at: number) => (dateOf(at) === dateOf(Date.now()) ? "today" : dateOf(at))
