import { Button } from "@veynode/ui"

import type { Place } from "../../data/nodes"
import { computerUsers, useComputerUseSettings, useStopComputerUse } from "../../shell/computer-use"

/** On the row of the chat whose agent uses this computer: what ends it, or the way to the permission it needs. */
export function ComputerUseButton({ place, sessionId }: { place: Place; sessionId: string }) {
  const { stop, isStopping } = useStopComputerUse(place, sessionId)
  const openSettings = useComputerUseSettings()
  const isBlocked = computerUsers(place).some((user) => user.isBlocked)
  // Only the person at that computer can give a permission.
  if (isBlocked && !place.isHere) return null
  const name = place.isHere ? "this computer" : place.name
  const label = isBlocked ? `Allow computer use on ${name}` : `Stop using ${name}`
  return (
    <Button
      size="sm"
      variant="outline"
      aria-label={label}
      title={label}
      disabled={isStopping}
      onClick={isBlocked ? openSettings : stop}
    >
      {isBlocked ? "Allow" : "Stop"}
    </Button>
  )
}
