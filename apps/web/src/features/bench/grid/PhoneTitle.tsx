import type { BenchTab } from "@veynode/protocol"
import { Button } from "@veynode/ui"
import { type ReactNode, useRef } from "react"

import { useAppNavigator } from "../../../navigation"
import { TabIcon, titleOf } from "../look"
import { lookNow } from "./sights"

type Tab = { key: string; sessionId: string; tab: BenchTab; count?: number | undefined }

/** So far a finger goes along the title to turn to the tab beside it. */
const TURN = 40

/** Opens the grid. `about`: the chat, or none for Global. */
function useOpenGrid(about: string | undefined) {
  const navigator = useAppNavigator()
  return () => {
    // The picture of the tab in front is there first: it takes a few ms.
    lookNow()
    if (navigator.getState().overlays.length === 0) navigator.openOverlay("tabs", { param: about })
  }
}

/** On a phone, in place of the row of tabs, which has room for one there: the tab in front, and how many there are. */
export function PhoneTitle({
  label,
  about,
  tabs,
  active,
  onSelect,
  children,
}: {
  /** What the page is called while no tab is in it. */
  label: string
  about: string | undefined
  tabs: Tab[]
  active: string | undefined
  onSelect: (key: string) => void
  /** The + button. */
  children: ReactNode
}) {
  const openGrid = useOpenGrid(about)
  const from = useRef<number>(undefined)
  const isTurned = useRef(false)
  const at = tabs.findIndex(({ key }) => key === active)
  const front = tabs[at]
  return (
    <>
      <div
        className="min-w-0 flex-1 touch-pan-y"
        onPointerDown={(e) => {
          from.current = e.clientX
          isTurned.current = false
        }}
        onPointerMove={(e) => {
          if (from.current === undefined || Math.abs(e.clientX - from.current) < TURN) return
          const next = tabs[at + (e.clientX < from.current ? 1 : -1)]
          from.current = undefined
          isTurned.current = true
          if (front && next) onSelect(next.key)
        }}
        onPointerUp={() => (from.current = undefined)}
        onPointerCancel={() => (from.current = undefined)}
      >
        {!front && <h1 className="truncate px-2 font-semibold">{label}</h1>}
        {front && (
          <Button
            variant="ghost"
            className="max-w-full justify-start gap-2 px-2 font-medium select-none"
            aria-label={`${titleOf(front.sessionId, front.tab)}, all tabs`}
            onClick={() => !isTurned.current && openGrid()}
          >
            <TabIcon sessionId={front.sessionId} tab={front.tab} size={20} />
            <span className="truncate">{titleOf(front.sessionId, front.tab)}</span>
            {front.count ? (
              <span className="text-sm font-normal text-muted-foreground tabular-nums">{front.count}</span>
            ) : null}
          </Button>
        )}
      </div>
      {tabs.length > 0 && (
        <>
          {children}
          <Button
            variant="ghost"
            size="icon"
            className="flex-none"
            aria-label={`All tabs, ${tabs.length}`}
            onClick={openGrid}
          >
            <span className="grid h-[21px] min-w-[21px] place-items-center rounded-[7px] border-[1.75px] border-current px-1 text-xs leading-none font-semibold tabular-nums">
              {tabs.length}
            </span>
          </Button>
        </>
      )}
    </>
  )
}
