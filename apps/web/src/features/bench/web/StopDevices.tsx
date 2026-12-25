import { Button } from "@veynode/ui"
import { MapPinIcon, MicIcon, VideoIcon } from "lucide-react"

import type { Lendable } from "./lend"

/** Says that a page hears or sees the person, or follows where they are, for as long as it does. A press ends that. */
export function StopDevices({
  uses,
  size,
  onStop,
}: {
  uses: readonly Lendable[]
  size: "icon-xs" | "icon-sm"
  onStop: () => void
}) {
  if (uses.length === 0) return null
  const label = `Stop the ${uses.join(" and the ")}`
  return (
    <Button
      type="button"
      variant="ghost"
      size={size}
      className="text-destructive"
      aria-label={label}
      title={label}
      onClick={onStop}
    >
      {uses.includes("camera") ? <VideoIcon /> : uses.includes("microphone") ? <MicIcon /> : <MapPinIcon />}
    </Button>
  )
}
