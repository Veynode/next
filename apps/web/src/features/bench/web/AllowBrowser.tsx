import { Button, Sticker } from "@veynode/ui"

import type { Place } from "../../../data/nodes"
import { useOpenTab } from "../use-tabs"

/** Linux does not let the browser of that computer start before the person has allowed it there, once. */
export function AllowBrowser({
  place: { name },
  sessionId,
  onRetry,
}: {
  place: Place
  sessionId: string
  onRetry: () => void
}) {
  const open = useOpenTab(sessionId)
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-5 px-6 pb-[var(--stack-inset-bottom,0px)] text-center">
      <Sticker kind="globe" size={56} />
      <div className="flex max-w-sm flex-col gap-1.5">
        <h2 className="font-medium">Allow the browser on {name}</h2>
        <p className="text-sm text-muted-foreground">
          Linux there does not let it keep web pages apart from the system. A command allows it, once. It is in the
          terminal for you: press Return, and then come back here.
        </p>
      </div>
      <div className="flex flex-wrap justify-center gap-2">
        <Button onClick={() => open({ kind: "terminal", for: "browser" })}>Open terminal</Button>
        <Button variant="outline" onClick={onRetry}>
          Try again
        </Button>
      </div>
    </div>
  )
}
