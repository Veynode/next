import { useMutation } from "@tanstack/react-query"
import { Link } from "@veynode/navigation/react"
import { Button, DropdownMenuItem } from "@veynode/ui"
import { PlusIcon } from "lucide-react"

import { useNodes } from "../../data/node"
import { type Place, placeKey, showsDesktop } from "../../data/nodes"
import { nodeMutation } from "../../data/queries"
import { useAppNavigator } from "../../navigation"
import { ComputerIcon } from "../../shell/ComputerIcon"
import { usePinnedDesktop } from "../../shell/pinned-desktops"
import { Browsers } from "./Browsers"
import { Row, RowActions, Rows } from "./Rows"

/**
 * The computer the page comes from and the ones it knows: whether each is there, and the way to its screen. In the app of
 * veynode.com those that let this browser in.
 */
export function ComputerList() {
  const { places } = useNodes()
  return (
    <div className="flex flex-col gap-5">
      <Rows>
        {places.map((place) => (
          <ComputerRow key={placeKey(place)} place={place} />
        ))}
      </Rows>
      <Browsers />
    </div>
  )
}

function ComputerRow({ place }: { place: Place }) {
  const { id, isHere, name, view } = place
  const navigator = useAppNavigator()
  const remove = useMutation(nodeMutation("computer/remove"))
  const pin = usePinnedDesktop(placeKey(place))
  const online = view.status === "online"
  return (
    <Row
      icon={<ComputerIcon place={place} size="row" />}
      name={name}
      detail={isHere ? "This computer" : online ? "Connected" : "Not connected"}
    >
      {online && showsDesktop(place) && <Control name={name} computerId={placeKey(place)} />}
      {(online || id !== undefined) && (
        <RowActions of={name}>
          {showsDesktop(place) && <DropdownMenuItem onClick={pin.toggle}>{pin.label}</DropdownMenuItem>}
          {online && (
            <>
              <DropdownMenuItem onClick={() => navigator.openOverlay("computer-name", { param: placeKey(place) })}>
                Rename
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => navigator.openOverlay("computer-icon", { param: placeKey(place) })}>
                Change icon
              </DropdownMenuItem>
            </>
          )}
          {id !== undefined && (
            <DropdownMenuItem variant="destructive" onClick={() => remove.mutate({ id })}>
              Remove
            </DropdownMenuItem>
          )}
        </RowActions>
      )}
    </Row>
  )
}

function Control({ name, computerId }: { name: string; computerId: string }) {
  const navigator = useAppNavigator()
  return (
    <Button
      size="sm"
      variant="outline"
      aria-label={`Control ${name}`}
      nativeButton={false}
      render={<Link to={navigator.href("/settings/computers/$computerId", { computerId })} />}
    >
      Control
    </Button>
  )
}

export function AddComputer() {
  const navigator = useAppNavigator()
  return (
    <Button
      variant="ghost"
      size="icon"
      aria-label="Add a computer"
      title="Add a computer"
      onClick={() => navigator.openOverlay("computer")}
    >
      <PlusIcon />
    </Button>
  )
}
