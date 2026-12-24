import { Button, DropdownMenuItem } from "@veynode/ui"
import { PlusIcon } from "lucide-react"

import { useNodes } from "../../data/node"
import { type Place, placeKey, showsDesktop } from "../../data/nodes"
import { useAppNavigator } from "../../navigation"
import { ComputerIcon } from "../../shell/ComputerIcon"
import { useScreenTab } from "../bench/use-global"
import { Row, RowActions, Rows } from "./Rows"

/** The computer the page comes from and the others of the account: whether each is there, and the way to its screen. */
export function ComputerList() {
  const { places } = useNodes()
  return (
    <Rows>
      {places.map((place) => (
        <ComputerRow key={placeKey(place)} place={place} />
      ))}
    </Rows>
  )
}

function ComputerRow({ place }: { place: Place }) {
  const { id, isHere, name, view } = place
  const navigator = useAppNavigator()
  const online = view.status === "online"
  return (
    <Row
      icon={<ComputerIcon place={place} size="row" />}
      name={name}
      detail={isHere ? "This computer" : online ? "Connected" : "Not connected"}
    >
      {online && showsDesktop(place) && <Control place={place} />}
      {(online || id !== undefined) && (
        <RowActions of={name}>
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
            <DropdownMenuItem
              variant="destructive"
              onClick={() => navigator.openOverlay("remove-device", { param: id })}
            >
              Remove
            </DropdownMenuItem>
          )}
        </RowActions>
      )}
    </Row>
  )
}

/** Opens its screen in a tab of Global. */
function Control({ place }: { place: Place }) {
  const tab = useScreenTab(place)
  if (!tab) return null
  return (
    <Button
      size="sm"
      variant="outline"
      aria-label={`Control ${place.name}`}
      disabled={tab.isOpening}
      onClick={tab.open}
    >
      Control
    </Button>
  )
}

/** Beside the page's title. */
export function OpenAddComputer() {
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
