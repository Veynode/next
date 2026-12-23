import { Spinner } from "@veynode/ui"
import { UnplugIcon } from "lucide-react"
import type { ReactNode } from "react"

import { useNodes } from "../../data/node"
import { type Place, placeKey } from "../../data/nodes"
import { ComputerIcon } from "../../shell/ComputerIcon"
import { Row, Rows } from "./Rows"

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
          <section key={placeKey(place)} aria-label={name} className="flex flex-col gap-1.5">
            <div className="flex h-8 items-center gap-2.5 px-3 max-md:h-10">
              <ComputerIcon place={place} size={20} />
              <h3 className="min-w-0 truncate text-sm font-medium max-md:text-base">{name}</h3>
              {isHere && <span className="flex-none text-xs text-muted-foreground max-md:text-sm">This computer</span>}
              {online && action && (
                // Above the rows' "…".
                <div className="-mr-[5px] ml-auto flex flex-none max-md:-mr-[9px]">{action(place)}</div>
              )}
            </div>
            {online ? children(place) : <Away place={place} />}
          </section>
        )
      })}
    </div>
  )
}

function Away({ place: { view } }: { place: Place }) {
  return (
    <Rows>
      {view.status === "connecting" ? (
        <Row icon={<Spinner className="size-4" />} name="Connecting" />
      ) : (
        <Row
          icon={<UnplugIcon className="size-5" />}
          name="Not connected"
          {...(view.status === "outdated" && OTHER_VERSION)}
        />
      )}
    </Rows>
  )
}
