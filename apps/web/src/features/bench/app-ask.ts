import type { TimelineItem, ToolItem } from "@veynode/chat/log"

import type { SessionView } from "../../data/open-sessions"

/** The first thing that an App of the chat waits for the person to allow: any App, or this one. */
export function appAskIn({ timeline: { items, cut } }: SessionView, appId?: string): ToolItem | undefined {
  const isIt = (item: TimelineItem): item is ToolItem =>
    item.kind === "tool" &&
    item.byApp !== undefined &&
    (appId === undefined || item.byApp === appId) &&
    item.ask !== undefined &&
    item.ask.answer === undefined
  return items.find(isIt) ?? cut?.find(isIt)
}
