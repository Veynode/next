import { Button, Notice } from "@veynode/ui"

import { usePlace } from "../../../data/node"
import { useBenchTabs, useBringTab } from "../use-tabs"

/**
 * A side chat of this one waits for an answer, and is not in front: it is in no list, and what is sent to a phone about
 * it leads here.
 */
export function SideChatNotice({ sessionId, className }: { sessionId: string; className: string }) {
  const { sides, status } = usePlace(sessionId).view
  const { tabs, panes, front } = useBenchTabs(sessionId)
  const bringTab = useBringTab(sessionId)
  // Nobody knows it without the node.
  if (status !== "online") return null
  const waiting = tabs.find(
    (tab) => tab.kind === "chat" && sides.some((side) => side.id === tab.sessionId && side.status === "waiting"),
  )
  const isSeen = front && panes.some((pane) => pane.front?.id === waiting?.id)
  if (!waiting || isSeen) return null
  return (
    <Notice className={className}>
      <span className="min-w-0 flex-1 truncate">A side chat is waiting for your answer</span>
      <Button size="sm" onClick={() => bringTab()(waiting.id)}>
        Show
      </Button>
    </Notice>
  )
}
