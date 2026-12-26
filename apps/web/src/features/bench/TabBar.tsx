import { useMode } from "@veynode/navigation/react"
import type { BenchTab } from "@veynode/protocol"
import { Button } from "@veynode/ui"
import { PlusIcon } from "lucide-react"
import type { ComponentProps, ReactNode } from "react"

import { NotSaved } from "./file/NotSaved"
import { PhoneTitle } from "./grid/PhoneTitle"
import { TabIcon, titleOf } from "./look"
import { TabStrip } from "./TabStrip"

/** At the top of a page that has tabs: a strip of them, and on a phone the one in front. `key`: what the strip calls the tab. */
export function TabBar({
  about,
  tabs,
  back,
  corner,
  onNew,
  ...strip
}: {
  /** The chat whose tabs they are, or none. */
  about: string | undefined
  tabs: { key: string; sessionId: string; tab: BenchTab; count?: number | undefined }[]
  /** Before the tabs, on a phone. */
  back: ReactNode
  /** At the end of the tabs, or the room that is kept free there. */
  corner?: ReactNode
  onNew: () => void
} & Omit<ComponentProps<typeof TabStrip>, "tabs" | "children">) {
  const phone = useMode() === "stack"
  // Without a tab the page itself is the blank one.
  const add = tabs.length > 0 && (
    <Button variant="ghost" size="icon" className="flex-none" aria-label="New tab" onClick={onNew}>
      <PlusIcon />
    </Button>
  )
  return (
    <header className="flex-none border-b pt-[var(--stack-inset-top,0px)] in-data-stack-tight:not-focus-within:hidden">
      <div className="flex h-(--title-bar) items-center gap-1 pr-2 pl-3 max-md:gap-0 max-md:pl-2">
        {back}
        {phone ? (
          <PhoneTitle label={strip.label} about={about} tabs={tabs} active={strip.active} onSelect={strip.onSelect}>
            {add}
          </PhoneTitle>
        ) : (
          <TabStrip
            {...strip}
            tabs={tabs.map(({ key, sessionId, tab, count }) => ({
              id: key,
              title: titleOf(sessionId, tab),
              icon: <TabIcon sessionId={sessionId} tab={tab} size={20} />,
              count,
              mark: tab.kind === "file" && <NotSaved sessionId={sessionId} path={tab.path} />,
            }))}
          >
            {add}
          </TabStrip>
        )}
        {corner}
      </div>
    </header>
  )
}
