import { useMode } from "@veynode/navigation/react"

/** An App keeps the touches on it. On a phone the swipe back starts here, over its left edge. */
export const SwipeEdge = () => useMode() === "stack" && <div aria-hidden className="absolute inset-y-0 left-0 w-4" />
