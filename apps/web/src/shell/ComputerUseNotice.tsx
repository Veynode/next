import { Button, Notice } from "@veynode/ui"
import { MousePointerClickIcon } from "lucide-react"

import { useNodes } from "../data/node"
import { type Place, placeKey } from "../data/nodes"
import { computerUser, useComputerUseSettings, useStopComputerUse } from "./computer-use"

/**
 * An agent uses the apps of a computer: said wherever the person is, with what ends it. Or it could not, with the
 * way to what is missing, which only the person at that computer can give. Nothing while neither is so.
 */
export function ComputerUseNotice({ place, className = "" }: { place: Place; className?: string }) {
  const user = computerUser(place)
  const { sessions } = useNodes()
  const { stop, isStopping } = useStopComputerUse(place)
  const openSettings = useComputerUseSettings()
  if (!user) return null
  const { sessionId, isBlocked } = user
  const title = sessions.find(({ id }) => id === sessionId)?.title
  const { isHere } = place
  return (
    <Notice className={className}>
      <MousePointerClickIcon className="size-4 flex-none" />
      <span className="line-clamp-2 min-w-0 flex-1 leading-snug" title={title}>
        {isBlocked
          ? `macOS does not allow computer use ${isHere ? "yet" : `on ${place.name}`}`
          : `Using ${isHere ? "this computer" : place.name}`}
      </span>
      {(isHere || !isBlocked) && (
        <Button size="sm" variant="outline" disabled={isStopping} onClick={isBlocked ? openSettings : stop}>
          {isBlocked ? "Allow" : "Stop"}
        </Button>
      )}
    </Notice>
  )
}

/** The same for each computer that the agent of this chat uses: its own, and others. */
export function ComputersInUse({ sessionId, className }: { sessionId: string; className: string }) {
  const { places } = useNodes()
  return places
    .filter((place) => computerUser(place)?.sessionId === sessionId)
    .map((place) => <ComputerUseNotice key={placeKey(place)} place={place} className={className} />)
}
