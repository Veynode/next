import type { BenchTab } from "@veynode/protocol"
import { Button } from "@veynode/ui"
import { PlusIcon } from "lucide-react"
import type { ComponentProps, ReactNode } from "react"

import { TabIcon, titleOf } from "./look"
import { TabStrip } from "./TabStrip"

/** At the top of a page that has tabs. `key`: what the strip calls the tab. */
export function TabBar({
  tabs,
  back,
  corner,
  onNew,
  ...strip
}: {
  tabs: { key: string; sessionId: string; tab: BenchTab; count?: number | undefined }[]
  /** Before the tabs, on a phone. */
  back: ReactNode
  /** At the end of the tabs, or the room that is kept free there. */
  corner?: ReactNode
  onNew: () => void
} & Omit<ComponentProps<typeof TabStrip>, "tabs" | "children">) {
  return (
    <header className="flex-none border-b pt-[var(--stack-inset-top,0px)] in-data-stack-tight:not-focus-within:hidden">
      <div className="flex h-(--title-bar) items-center gap-1 pr-2 pl-3 max-md:gap-0 max-md:pl-2">
        {back}
        <TabStrip
          {...strip}
          tabs={tabs.map(({ key, sessionId, tab, count }) => ({
            id: key,
            title: titleOf(sessionId, tab),
            icon: <TabIcon sessionId={sessionId} tab={tab} size={20} />,
            count,
          }))}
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
  )
}
