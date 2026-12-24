import { useMode } from "@veynode/navigation/react"
import { ContextMenu, ContextMenuTrigger, DropdownMenuContent } from "@veynode/ui"
import type { ReactElement, ReactNode } from "react"

import { useAppNavigator } from "../navigation"

/** What can be done with a row comes with a right click or a long press: in a menu, on a phone in a dialog. */
export function RowMenu(props: {
  overlay: "chat" | "folder"
  /** What the overlay is about. */
  param: string
  row: ReactElement
  items: ReactNode
  /** It is asked for. False: not now, for the finger may still drag the row. */
  onOpen: () => boolean
  children: ReactNode
}) {
  const navigator = useAppNavigator()
  const phone = useMode() === "stack"
  return (
    <ContextMenu
      onOpenChange={(opens, details) => {
        if (!opens) return
        if (!props.onOpen()) return details.cancel()
        if (!phone) return
        details.cancel()
        // Android tells of one long press twice.
        if (navigator.getState().overlays.length === 0) navigator.openOverlay(props.overlay, { param: props.param })
      }}
    >
      <ContextMenuTrigger render={props.row} className="select-none">
        {props.children}
      </ContextMenuTrigger>
      <DropdownMenuContent className="w-56">{props.items}</DropdownMenuContent>
    </ContextMenu>
  )
}
