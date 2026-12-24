import type { BenchTab } from "@veynode/protocol"
import { Button, Notice } from "@veynode/ui"

import { TabIcon, titleOf } from "../look"

/** What the agent uses now, with the way to it: on a phone it does not come up by itself. */
export function AtWorkNotice({
  sessionId,
  tab,
  onShow,
  className,
}: {
  sessionId: string
  tab: BenchTab
  onShow: () => void
  className: string
}) {
  return (
    <Notice className={className}>
      <TabIcon sessionId={sessionId} tab={tab} size={20} />
      <span className="min-w-0 flex-1 truncate">Using {titleOf(sessionId, tab)}</span>
      <Button size="sm" variant="outline" onClick={onShow}>
        Show
      </Button>
    </Notice>
  )
}
