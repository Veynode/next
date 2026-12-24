import type { ReactNode, Ref } from "react"
import { Link, useMode, useStackState } from "@veynode/navigation/react"
import { SidebarMenuButton, SidebarMenuItem } from "@veynode/ui"

import { Dot } from "./Dot"
import { isGlobal, isSession, type PageName, useAppNavigator } from "../navigation"

type NavRowProps = {
  icon: ReactNode
  label: string
  /** How many things are there. None is not said. */
  count?: number
  /** A dot: something waits for the person there, went wrong, or is new. */
  mark?: "asks" | "failed" | "new" | undefined
  ref?: Ref<HTMLLIElement>
} & (
  | {
      page: PageName
      to: string
      /** The dialog that a wide screen opens instead, over the page that is there. */
      overlay?: string
    }
  /** It has no page: a dialog everywhere. */
  | { page?: never; to?: never; overlay: string }
)

/** A list's row that leads to a page or a dialog, marked while that page is open beside the list. */
export function NavRow({ page, to, icon, label, overlay, count = 0, mark, ref }: NavRowProps) {
  const navigator = useAppNavigator()
  const wide = useMode() !== "stack"
  const { stack, notFound } = useStackState()
  // A session and Tabs have rows of their own, also over another page.
  const isHere = stack.some(isGlobal) ? page === "/tabs" : stack.some((entry) => entry.name === page)
  const open = !notFound && isHere && !stack.some(isSession)
  return (
    <SidebarMenuItem ref={ref}>
      <SidebarMenuButton
        tooltip={label}
        isActive={wide && open}
        render={
          overlay && (wide || to === undefined) ? (
            <button type="button" onClick={() => navigator.openOverlay(overlay)} />
          ) : (
            <Link to={to!} />
          )
        }
      >
        {icon}
        <span>{label}</span>
        {mark && <Dot look={mark} className="ml-auto mr-1" />}
        {count > 0 && (
          <span className="ml-auto pr-1 text-xs text-muted-foreground tabular-nums group-data-[collapsible=icon]:hidden max-md:text-sm">
            {count}
          </span>
        )}
      </SidebarMenuButton>
    </SidebarMenuItem>
  )
}
