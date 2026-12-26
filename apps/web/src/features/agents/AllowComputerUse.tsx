import { Button } from "@veynode/ui"

import { useComputerUseSettings } from "../../shell/computer-use"

/** On the row of a chat whose agent may not use this computer yet. What ends the use is on the composer of the chat. */
export function AllowComputerUse() {
  const openSettings = useComputerUseSettings()
  const label = "Allow computer use on this computer"
  return (
    <Button size="sm" variant="outline" aria-label={label} title={label} onClick={openSettings}>
      Allow
    </Button>
  )
}
