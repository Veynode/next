import { Button, ContextMenu, ContextMenuTrigger, DropdownMenuContent, useIsMobile } from "@veynode/ui"
import { type ReactNode, useState } from "react"

import { type Deed, DeedItems } from "./MoreMenu"

/** What a row is as high as: two lines of words. */
const HEIGHT = 48
const PHONE_HEIGHT = 56
export const useRowHeight = (): number => (useIsMobile() ? PHONE_HEIGHT : HEIGHT)

type RowsProps<Item> = { items: Item[]; deedsOf: (item: Item) => Deed[]; children: ReactNode }

/** Commits or stashes to scroll through, each a `Row`. A right click has what can be done with one. */
export function Rows<Item extends { hash: string }>({ items, deedsOf, children }: RowsProps<Item>) {
  const phone = useIsMobile()
  /** The one the menu is about. There is one menu for all rows. */
  const [meant, setMeant] = useState<Item>()
  return (
    <ContextMenu
      // On a phone one that is open has the same in its own menu.
      onOpenChange={(opens, details) => opens && (phone || !meant) && details.cancel()}
    >
      <ContextMenuTrigger
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-1.5 pb-[calc(12px+var(--inset-bottom))]"
        onContextMenuCapture={(event) => {
          const row = (event.target as Element).closest<HTMLElement>("[data-hash]")
          setMeant(items.find(({ hash }) => hash === row?.dataset.hash))
        }}
      >
        {children}
      </ContextMenuTrigger>
      <DropdownMenuContent className="w-60">{meant && <DeedItems deeds={deedsOf(meant)} />}</DropdownMenuContent>
    </ContextMenu>
  )
}

type RowProps = {
  hash: string
  /** Before the words. */
  mark?: ReactNode
  title: ReactNode
  detail: ReactNode
  onClick: () => void
}

export function Row({ hash, mark, title, detail, onClick }: RowProps) {
  const height = useRowHeight()
  return (
    <Button
      data-wide
      data-hash={hash}
      variant="ghost"
      // Of a long list only what is seen is drawn.
      className="flex w-full justify-start gap-2 border-0 px-3 py-0 text-left font-normal [content-visibility:auto]"
      style={{ height, containIntrinsicHeight: height }}
      onClick={onClick}
    >
      {mark}
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="flex items-center gap-1.5">{title}</span>
        <span className="truncate text-xs text-muted-foreground max-md:text-sm">{detail}</span>
      </span>
    </Button>
  )
}
