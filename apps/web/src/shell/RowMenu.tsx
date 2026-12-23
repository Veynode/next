import { useMode } from "@veynode/navigation/react"
import { ContextMenu, ContextMenuTrigger, DropdownMenuContent } from "@veynode/ui"
import { type ReactElement, type ReactNode, useRef } from "react"

import { useAppNavigator } from "../navigation"

/** What can be done with a row comes with a right click or a long press: in a menu, on a phone in a dialog. */
export function RowMenu(props: {
  overlay: "chat" | "folder" | "pinned-desktop"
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
  const held = useRef(false)
  return (
    <ContextMenu
      onOpenChange={(opens, details) => {
        if (!opens) return
        if (!props.onOpen()) return details.cancel()
        held.current = true
        if (!phone) return
        details.cancel()
        // Android tells of one long press twice.
        if (navigator.getState().overlays.length === 0) navigator.openOverlay(props.overlay, { param: props.param })
      }}
    >
      <ContextMenuTrigger
        render={props.row}
        className="select-none"
        onTouchStart={() => {
          held.current = false
        }}
        // The finger that opened it does not tap as well.
        onTouchEnd={(event) => held.current && event.preventDefault()}
      >
        {props.children}
      </ContextMenuTrigger>
      <DropdownMenuContent className="w-56">{props.items}</DropdownMenuContent>
    </ContextMenu>
  )
}
