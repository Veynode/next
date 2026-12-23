import type { BenchTab, Session } from "@veynode/protocol"
import type { ComponentProps, ReactNode } from "react"

import { contentOf, type FromAbove } from "./kinds"
import { useLinks } from "./links"
import { titleOf } from "./look"
import { TabBar } from "./TabBar"
import { useGit } from "./use-git"

/** The bench, or a part of it: its tabs, and under them the one in front. */
export function BenchPane({
  id,
  session,
  tabs,
  front,
  fromAbove,
  notice,
  empty,
  onUse,
  ...bar
}: {
  id: number
  session: Session
  tabs: BenchTab[]
  front: BenchTab | undefined
  fromAbove: FromAbove
  notice: ReactNode
  /** Where no tab is in front, or a blank one. */
  empty: ReactNode
  /** The person does something in it. */
  onUse: () => void
} & Omit<ComponentProps<typeof TabBar>, "tabs" | "active">) {
  const changes = useGit(
    session.id,
    tabs.some(({ id }) => id === "git"),
  )?.uncommitted.total
  return (
    <div
      data-pane={id}
      className="flex min-h-0 min-w-0 flex-1 flex-col"
      onPointerDownCapture={onUse}
      onFocusCapture={onUse}
      onClick={useLinks(session.id)}
    >
      <TabBar
        {...bar}
        tabs={tabs.map((tab) => ({
          key: tab.id,
          sessionId: session.id,
          tab,
          count: tab.id === "git" ? changes : undefined,
        }))}
        active={front?.id}
      />
      {notice}
      <div data-content="" className="flex min-h-0 flex-1 flex-col">
        {front && front.kind !== "blank" ? (
          <div role="tabpanel" aria-label={titleOf(session.id, front)} className="flex min-h-0 flex-1 flex-col">
            {contentOf(front, session, fromAbove)}
          </div>
        ) : (
          empty
        )}
      </div>
    </div>
  )
}
