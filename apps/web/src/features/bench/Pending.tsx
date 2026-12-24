import { Spinner } from "@veynode/ui"

import { Empty } from "../../shell/Page"

/** In place of what the node was asked for. `why`: it does not come, for this reason. */
export function Pending({ why }: { why: string | undefined }) {
  if (why !== undefined) return <Empty title={why} />
  return (
    // Mostly it is here in a moment: a spinner would only flash.
    <div className="grid flex-1 animate-in place-items-center delay-300 fill-mode-both fade-in">
      <Spinner />
    </div>
  )
}
