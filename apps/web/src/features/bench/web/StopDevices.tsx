import type { WebDevice } from "@veynode/protocol"
import { Button } from "@veynode/ui"
import { MicIcon, VideoIcon } from "lucide-react"

/** Says that a page hears or sees the person, for as long as it does. A press ends that. */
export function StopDevices({
  uses,
  size,
  onStop,
}: {
  uses: readonly WebDevice[]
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
      {uses.includes("camera") ? <VideoIcon /> : <MicIcon />}
    </Button>
  )
}
