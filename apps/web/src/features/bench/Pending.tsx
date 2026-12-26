import { Spinner } from "@veynode/ui"

import { Disconnected } from "../../data/link"
import { usePlace } from "../../data/node"
import { NotConnected } from "../../shell/NotConnected"
import { Empty } from "../../shell/Page"

/** In place of what the chat's computer was asked for. `error`: it refused. */
export function Pending({ sessionId, error }: { sessionId: string; error?: Error | null | undefined }) {
  const place = usePlace(sessionId)
  if (place.view.status !== "online") return <NotConnected place={place} />
  // One that went with the connection is asked for again.
  if (error && !(error instanceof Disconnected)) return <Empty title={error.message} state="failed" />
  return (
    // Mostly it is here in a moment: a spinner would only flash.
    <div className="grid flex-1 animate-in place-items-center delay-300 fill-mode-both fade-in">
      <Spinner />
    </div>
  )
}
