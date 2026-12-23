import { Button, Notice } from "@veynode/ui"
import { MousePointerClickIcon } from "lucide-react"

import type { Place } from "../data/nodes"
import { computerUser, useComputerUseSettings, useStopComputerUse } from "./computer-use"

/**
 * An agent uses the apps of a computer: said wherever the person is, with what ends it. Or it could not, with the
 * way to what is missing, which only the person at that computer can give. Nothing while neither is so.
 */
export function ComputerUseNotice({ place, className = "" }: { place: Place; className?: string }) {
  const user = computerUser(place)
  const { stop, isStopping } = useStopComputerUse(place)
  const openSettings = useComputerUseSettings()
  if (!user) return null
  const { session, isBlocked } = user
  const { isHere } = place
  return (
    <Notice className={className}>
      <MousePointerClickIcon className="size-4 flex-none" />
      <span className="line-clamp-2 min-w-0 flex-1 leading-snug" title={session.title}>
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
