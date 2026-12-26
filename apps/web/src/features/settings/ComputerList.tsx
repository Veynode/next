import { useQuery } from "@tanstack/react-query"
import { Link, useMode } from "@veynode/navigation/react"
import { Button } from "@veynode/ui"
import { ChevronRightIcon, PlusIcon } from "lucide-react"

import { useNodes } from "../../data/node"
import { hasUpdate, type Place, placeKey, showsDesktop, tooOld } from "../../data/nodes"
import { COMPUTER_SETTINGS, computerParam, useAppNavigator } from "../../navigation"
import { accountQuery, ONLY_CONTROLLED, useOnlyControlled } from "../../shell/account"
import { ComputerIcon } from "../../shell/ComputerIcon"
import { stateOf } from "../../shell/reach"
import { useScreenTab } from "../bench/use-global"
import { ComputerActions, ComputerSettings } from "./ComputerSettings"
import { Row, Rows } from "./Rows"

/** The computer the page comes from and the others of the account, each leading to its settings. A single one has them here. */
export function ComputerList() {
  const { places } = useNodes()
  const [first, ...others] = places
  const only = others.length === 0 ? first : undefined
  return (
    <div className="flex flex-col gap-4">
      <Rows>
        {places.map((place) => (
          <ComputerRow key={placeKey(place)} place={place} isOnly={place === only} />
        ))}
      </Rows>
      {only && <ComputerSettings place={only} />}
    </div>
  )
}

function ComputerRow({ place, isOnly }: { place: Place; isOnly: boolean }) {
  const { id, name, view } = place
  const online = view.status === "online"
  const { data: account } = useQuery(accountQuery)
  const isControlled = place.isHere ? account?.controlled : account?.devices.find((one) => one.id === id)?.controlled
  const state = stateOf(place)
  // On a phone there is no room for more beside Control, which says too that it is connected.
  const detail =
    hasUpdate(place) && !tooOld(view)
      ? "Update available"
      : isControlled
        ? online && !place.isHere
          ? ONLY_CONTROLLED
          : `${state} · ${ONLY_CONTROLLED}`
        : state
  return (
    <Row
      icon={<ComputerIcon place={place} size="row" />}
      name={isOnly ? name : <ToComputer place={place} />}
      detail={detail}
    >
      {online && showsDesktop(place) && <Control place={place} />}
      {isOnly ? (
        <ComputerActions place={place} />
      ) : (
        <ChevronRightIcon className="size-4 flex-none text-muted-foreground" />
      )}
    </Row>
  )
}

/** Its name. The whole row is pressed, but for what lies above. */
function ToComputer({ place }: { place: Place }) {
  const navigator = useAppNavigator()
  const phone = useMode() === "stack"
  const key = placeKey(place)
  const look =
    "min-w-0 truncate text-left outline-none after:absolute after:inset-0 after:rounded-2xl hover:after:bg-foreground/5 focus-visible:after:ring-2 focus-visible:after:ring-ring active:after:bg-foreground/5"
  return phone ? (
    <Link className={look} to={navigator.href(COMPUTER_SETTINGS, { computerId: key })}>
      {place.name}
    </Link>
  ) : (
    <button
      type="button"
      className={look}
      onClick={() => navigator.openOverlay("settings", { param: computerParam(key), replace: true })}
    >
      {place.name}
    </button>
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
      className="relative z-1"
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
  if (useOnlyControlled()) return null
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
