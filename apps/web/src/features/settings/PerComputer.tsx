import { Spinner } from "@veynode/ui"
import { UnplugIcon } from "lucide-react"
import type { ReactNode } from "react"

import { useNodes } from "../../data/node"
import { type Place, placeKey } from "../../data/nodes"
import { ComputerIcon } from "../../shell/ComputerIcon"
import { Row, Rows, Section } from "./Rows"

/** For the row of a computer whose Veynode this page cannot speak with. */
export const OTHER_VERSION = {
  problem: "Other version",
  reason: "This page and Veynode there are different versions. Update Veynode, then reload.",
}

type PerComputerProps = {
  /** What one of them has. It is connected. */
  children: (place: Place) => ReactNode
  /** One button beside its name. */
  action?: (place: Place) => ReactNode
}

/** What each computer has, under its name. Where there is only one, the page's title says enough. */
export function PerComputer({ children, action }: PerComputerProps) {
  const { places } = useNodes()
  const [first, ...others] = places
  if (first && others.length === 0) return first.view.status === "online" ? children(first) : <Away place={first} />
  return (
    <div className="flex flex-col gap-5">
      {places.map((place) => {
        const { isHere, name, view } = place
        const online = view.status === "online"
        return (
          <Section
            key={placeKey(place)}
            icon={<ComputerIcon place={place} size={20} />}
            name={name}
            note={isHere && "This computer"}
            action={online && action?.(place)}
          >
            {online ? children(place) : <Away place={place} />}
          </Section>
        )
      })}
    </div>
  )
}

function Away({ place }: { place: Place }) {
  const { view, reach } = place
  return (
    <Rows>
      {view.status === "connecting" || reach === "lapse" || reach === "reconnecting" ? (
        <Row icon={<Spinner />} name={view.status === "connecting" ? "Connecting" : "Reconnecting"} />
      ) : (
        <Row icon={<UnplugIcon />} name="Not connected" {...(view.status === "outdated" && OTHER_VERSION)} />
      )}
    </Rows>
  )
}
