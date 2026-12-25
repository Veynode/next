import { useQuery } from "@tanstack/react-query"
import { Link, usePage } from "@veynode/navigation/react"
import { Spinner } from "@veynode/ui"
import type { ReactNode } from "react"

import { isPlaceHeld, type Place, placeKey, showsDesktop } from "../../data/nodes"
import { screenQuery } from "../../data/queries"
import { ComputerIcon } from "../../shell/ComputerIcon"
import { stateOf } from "../../shell/reach"
import { useScreenTab } from "./use-global"
import "./computers.css"

/**
 * Every computer with what its screen shows, side by side: on Overview, and in the list of a phone. Those that are away
 * come last, and `children` after them.
 */
export function Computers({ places, children }: { places: Place[]; children?: ReactNode }) {
  const isAway = (place: Place) => Number(!isPlaceHeld(place) && place.view.status !== "connecting")
  return (
    <ul data-slot="computers" aria-label="Computers">
      {places
        .toSorted((a, b) => isAway(a) - isAway(b))
        .map((place) => (
          <Computer key={placeKey(place)} place={place} />
        ))}
      {children}
    </ul>
  )
}

/** Its picture leads to its screen, a tab of Global. Without one, as of the computer the person sits at, its icon is there. */
function Computer({ place }: { place: Place }) {
  const tab = useScreenTab(place)
  const { data, isError } = useQuery(screenQuery(place, usePage().active))
  const { name, view } = place
  const online = isPlaceHeld(place)
  const coming = view.status === "connecting"
  const picture = online && !isError ? data : undefined
  const screen = picture ? (
    <img src={`data:${picture.mimeType};base64,${picture.data}`} alt="" decoding="sync" draggable={false} />
  ) : (
    <ComputerIcon place={place} size={56} />
  )
  return (
    <li data-slot="computer" data-away={online || coming ? undefined : ""}>
      {!online || !showsDesktop(place) || !tab ? (
        <div data-part="screen">{screen}</div>
      ) : tab.href !== undefined ? (
        <Link to={tab.href} data-part="screen" aria-label={`Desktop of ${name}`}>
          {screen}
        </Link>
      ) : (
        <button
          type="button"
          data-part="screen"
          data-opening={tab.isOpening ? "" : undefined}
          aria-label={`Desktop of ${name}`}
          onClick={() => !tab.isOpening && tab.open()}
        >
          {screen}
          {tab.isOpening && <Spinner />}
        </button>
      )}
      <span data-part="name">{name}</span>
      <span data-part="status">{coming ? "Connecting" : stateOf(place)}</span>
    </li>
  )
}
