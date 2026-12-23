import type { BenchTab, Session } from "@veynode/protocol"
import { Button } from "@veynode/ui"
import { PlusIcon } from "lucide-react"
import type { ComponentProps, ReactNode } from "react"

import { contentOf, type FromAbove, TabIcon, titleOf } from "./kinds"
import { useLinks } from "./links"
import { TabStrip } from "./TabStrip"
import { useGit } from "./use-git"

/** The bench, or a part of it: its tabs, and under them the one in front. */
export function BenchPane({
  id,
  session,
  tabs,
  front,
  fromAbove,
  back,
  corner,
  notice,
  empty,
  onUse,
  onNew,
  ...strip
}: {
  id: number
  session: Session
  tabs: BenchTab[]
  front: BenchTab | undefined
  fromAbove: FromAbove
  /** Before the tabs, on a phone. */
  back: ReactNode
  /** At the end of the tabs, or the room that is kept free there. */
  corner: ReactNode
  notice: ReactNode
  /** Where no tab is in front, or a blank one. */
  empty: ReactNode
  /** The person does something in it. */
  onUse: () => void
  onNew: () => void
} & Omit<ComponentProps<typeof TabStrip>, "tabs" | "active" | "children">) {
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
      <header className="flex-none border-b pt-[var(--stack-inset-top,0px)] in-data-stack-tight:not-focus-within:hidden">
        <div className="flex h-(--title-bar) items-center gap-1 pr-2 pl-3 max-md:gap-0 max-md:pl-2">
          {back}
          <TabStrip
            {...strip}
            tabs={tabs.map((tab) => ({
              id: tab.id,
              title: titleOf(tab),
              icon: <TabIcon sessionId={session.id} tab={tab} size={20} />,
              count: tab.id === "git" ? changes : undefined,
            }))}
            active={front?.id}
          >
            {/* Without a tab the page itself is the blank one. */}
            {tabs.length > 0 && (
              <Button variant="ghost" size="icon" className="flex-none" aria-label="New tab" onClick={onNew}>
                <PlusIcon />
              </Button>
            )}
          </TabStrip>
          {corner}
        </div>
      </header>
      {notice}
      <div data-content="" className="flex min-h-0 flex-1 flex-col">
        {front && front.kind !== "blank" ? (
          <div role="tabpanel" aria-label={titleOf(front)} className="flex min-h-0 flex-1 flex-col">
            {contentOf(front, session, fromAbove)}
          </div>
        ) : (
          empty
        )}
      </div>
    </div>
  )
}
