import { useMutation, useQuery } from "@tanstack/react-query"
import { Link, usePage } from "@veynode/navigation/react"
import { Button, Spinner } from "@veynode/ui"
import { SquareTerminalIcon } from "lucide-react"

import { type Place, placeKey, showsDesktop } from "../../data/nodes"
import { nodeMutation } from "../../data/queries"
import { useAppNavigator } from "../../navigation"
import { ComputerIcon } from "../../shell/ComputerIcon"
import { screenQuery } from "./queries"
import { useLinkFromOverview } from "./session-link"

/** Every computer with what its screen shows, side by side. Those that are away come last. */
export function Computers({ places }: { places: Place[] }) {
  const isAway = ({ view }: Place) => Number(view.status !== "online")
  return (
    <ul data-slot="overview-computers" aria-label="Computers">
      {places
        .toSorted((a, b) => isAway(a) - isAway(b))
        .map((place) => (
          <Computer key={place.id ?? ""} place={place} />
        ))}
    </ul>
  )
}

/** Its picture leads to its screen. Without one, as of the computer the person sits at, its icon is there. */
function Computer({ place }: { place: Place }) {
  const navigator = useAppNavigator()
  const linkTo = useLinkFromOverview()
  const { data, isError } = useQuery(screenQuery(place, usePage().active))
  const start = useMutation({
    ...nodeMutation("terminal/create", place.node),
    onSuccess: ({ id }) => navigator.navigate(linkTo(id)),
  })
  const { isHere, name, view } = place
  const online = view.status === "online"
  const picture = online && !isError ? data : undefined
  const screen = picture ? (
    <img src={`data:${picture.mimeType};base64,${picture.data}`} alt="" decoding="sync" draggable={false} />
  ) : (
    <ComputerIcon place={place} size={56} />
  )
  return (
    <li data-slot="overview-computer" data-away={online ? undefined : ""}>
      {online && showsDesktop(place) ? (
        <Link
          to={navigator.href("/overview/computers/$computerId", { computerId: placeKey(place) })}
          data-part="screen"
          aria-label={`Desktop of ${name}`}
        >
          {screen}
        </Link>
      ) : (
        <div data-part="screen">{screen}</div>
      )}
      <span data-part="name">{name}</span>
      <span data-part="status">{online ? (isHere ? "This computer" : "Connected") : "Not connected"}</span>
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
