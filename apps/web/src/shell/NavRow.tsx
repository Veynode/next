import type { ReactNode } from "react"
import { Link, useMode, useStackState } from "@veynode/navigation/react"
import { SidebarMenuButton, SidebarMenuItem } from "@veynode/ui"

import { isSession, type PageName, useAppNavigator } from "../navigation"

type NavRowProps = {
  page: PageName
  to: string
  icon: ReactNode
  label: string
  /** The dialog that a wide screen opens instead, over the page that is there. */
  overlay?: string
}

/** A list's row that leads to a page, marked while that page is open beside the list. A session has a row of its own. */
export function NavRow({ page, to, icon, label, overlay }: NavRowProps) {
  const navigator = useAppNavigator()
  const wide = useMode() !== "stack"
  const { stack, notFound } = useStackState()
  const open = !notFound && stack.some((entry) => entry.name === page) && !stack.some(isSession)
  return (
    <SidebarMenuItem>
      <SidebarMenuButton
        tooltip={label}
        isActive={wide && open}
        render={
          wide && overlay ? <button type="button" onClick={() => navigator.openOverlay(overlay)} /> : <Link to={to} />
        }
      >
        {icon}
        <span>{label}</span>
      </SidebarMenuButton>
    </SidebarMenuItem>
  )
}
