import { useMutation } from "@tanstack/react-query"
import { Link } from "@veynode/navigation/react"
import { Button, Spinner } from "@veynode/ui"
import { MonitorIcon, SquareTerminalIcon } from "lucide-react"

import { type Place, placeKey, showsDesktop } from "../../data/nodes"
import { nodeMutation } from "../../data/queries"
import { useAppNavigator } from "../../navigation"
import { ComputerIcon } from "../../shell/ComputerIcon"
import { useLinkFromOverview } from "./session-link"

/** On a phone the icon is enough, and as large as a finger. */
const BUTTON = "text-muted-foreground max-md:w-11 max-md:px-0 max-md:[--control:44px]"
const GLYPH = "size-4 max-md:size-5"
const WORD = "max-md:sr-only"

/** Every computer, with the way to its screen and to a new terminal on it. Those that are away come last. */
export function ComputerRows({ places }: { places: Place[] }) {
  const isAway = ({ view }: Place) => Number(view.status !== "online")
  return (
    <ul className="flex flex-col">
      {places
        .toSorted((a, b) => isAway(a) - isAway(b))
        .map((place) => (
          <ComputerRow key={place.id ?? ""} place={place} />
        ))}
    </ul>
  )
}

function ComputerRow({ place }: { place: Place }) {
  const navigator = useAppNavigator()
  const linkTo = useLinkFromOverview()
  const start = useMutation({
    ...nodeMutation("terminal/create", place.node),
    onSuccess: ({ id }) => navigator.navigate(linkTo(id)),
  })
  const { isHere, name, view } = place
  const online = view.status === "online"
  const note = online ? isHere && "This computer" : "Not connected"
  return (
    <li className="flex h-11 items-center gap-2.5 pl-3 text-sm max-md:h-auto max-md:min-h-13 max-md:gap-3 max-md:py-1.5">
      <span className={`flex-none max-md:*:size-7! ${online ? "" : "opacity-50"}`}>
        <ComputerIcon place={place} size={24} />
      </span>
      <div className="flex min-w-0 flex-1 items-center gap-2.5 max-md:flex-col max-md:items-start max-md:gap-0.5">
        <span className={`max-w-full truncate font-medium max-md:text-base ${online ? "" : "text-muted-foreground"}`}>
          {name}
        </span>
        {note && (
          <span
            className={`flex-none text-xs text-muted-foreground max-md:text-sm ${online ? "" : "md:ml-auto md:pr-3"}`}
          >
            {note}
          </span>
        )}
      </div>
      {online && (
        <div className="flex flex-none items-center">
          {showsDesktop(place) && (
            <Button
              variant="ghost"
              size="sm"
              className={BUTTON}
              title={`Desktop of ${name}`}
              nativeButton={false}
              render={<Link to={navigator.href("/overview/computers/$computerId", { computerId: placeKey(place) })} />}
            >
              <MonitorIcon className={GLYPH} />
              <span className={WORD}>Desktop</span>
            </Button>
          )}
          <Button
            variant="ghost"
            size="sm"
            className={BUTTON}
            title={`New terminal on ${name}`}
            disabled={start.isPending}
            onClick={() => start.mutate({})}
          >
            {start.isPending ? <Spinner className={GLYPH} /> : <SquareTerminalIcon className={GLYPH} />}
            <span className={WORD}>Terminal</span>
          </Button>
        </div>
      )}
    </li>
  )
}
