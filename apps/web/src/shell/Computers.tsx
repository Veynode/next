import { useMutation, useQuery } from "@tanstack/react-query"
import { Link, useMode, usePage } from "@veynode/navigation/react"
import { Button, Spinner } from "@veynode/ui"
import { SquareTerminalIcon } from "lucide-react"

import { type Place, placeKey, showsDesktop } from "../data/nodes"
import { nodeMutation, screenQuery } from "../data/queries"
import { useAppNavigator } from "../navigation"
import { ComputerIcon } from "./ComputerIcon"
import "./computers.css"

type ComputersProps = {
  places: Place[]
  /** The address of a session: that of a terminal which is opened here. */
  linkTo: (sessionId: string) => string
}

/**
 * Every computer with what its screen shows, side by side: on Overview, and in the list of a phone. Those that are away
 * come last.
 */
export function Computers({ places, linkTo }: ComputersProps) {
  const isAway = ({ view }: Place) => Number(view.status !== "online" && view.status !== "connecting")
  return (
    <ul data-slot="computers" aria-label="Computers">
      {places
        .toSorted((a, b) => isAway(a) - isAway(b))
        .map((place) => (
          <Computer key={place.id ?? ""} place={place} linkTo={linkTo} />
        ))}
    </ul>
  )
}

/** Its picture leads to its screen. Without one, as of the computer the person sits at, its icon is there. */
function Computer({ place, linkTo }: { place: Place; linkTo: ComputersProps["linkTo"] }) {
  const navigator = useAppNavigator()
  const phone = useMode() === "stack"
  const { data, isError } = useQuery(screenQuery(place, usePage().active))
  const start = useMutation({
    ...nodeMutation("terminal/create", place.node),
    onSuccess: ({ id }) => navigator.navigate(linkTo(id)),
  })
  const { isHere, name, view } = place
  const online = view.status === "online"
  const coming = view.status === "connecting"
  const computerId = placeKey(place)
  const picture = online && !isError ? data : undefined
  const screen = picture ? (
    <img src={`data:${picture.mimeType};base64,${picture.data}`} alt="" decoding="sync" draggable={false} />
  ) : (
    <ComputerIcon place={place} size={56} />
  )
  return (
    <li data-slot="computer" data-away={online || coming ? undefined : ""}>
      {online && showsDesktop(place) ? (
        <Link
          // The way back is to where this is.
          to={navigator.href(phone ? "/computers/$computerId" : "/overview/computers/$computerId", { computerId })}
          data-part="screen"
          aria-label={`Desktop of ${name}`}
        >
          {screen}
        </Link>
      ) : (
        <div data-part="screen">{screen}</div>
      )}
      <span data-part="name">{name}</span>
      <span data-part="status">
        {coming ? "Connecting" : !online ? "Not connected" : isHere ? "This computer" : "Connected"}
      </span>
      {online && (
        <Button
          variant="ghost"
          size="icon"
          data-part="terminal"
          title={`New terminal on ${name}`}
          disabled={start.isPending}
          onClick={() => start.mutate({})}
        >
          {start.isPending ? <Spinner /> : <SquareTerminalIcon />}
        </Button>
      )}
    </li>
  )
}
