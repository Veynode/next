import { Link, useMode, useStackState } from "@veynode/navigation/react"
import { DropdownMenuItem, SidebarMenuButton, SidebarMenuItem } from "@veynode/ui"
import { useAtomValue } from "jotai"

import { useNodes } from "../../data/node"
import { type Place, placeKey, showsDesktop } from "../../data/nodes"
import { useAppNavigator } from "../../navigation"
import { ComputerIcon } from "../../shell/ComputerIcon"
import { pinnedDesktopsAtom, usePinnedDesktop } from "../../shell/pinned-desktops"
import { RowMenu } from "../../shell/RowMenu"

/** The rows of the list that lead to a computer's screen. One that is away keeps its row. */
export function PinnedDesktops() {
  const { places } = useNodes()
  return useAtomValue(pinnedDesktopsAtom).map((key) => {
    const place = places.find((one) => placeKey(one) === key)
    return place && showsDesktop(place) && <PinnedDesktop key={key} place={place} />
  })
}

function PinnedDesktop({ place }: { place: Place }) {
  const { name, view } = place
  const computerId = placeKey(place)
  const { label, toggle } = usePinnedDesktop(computerId)
  const navigator = useAppNavigator()
  const wide = useMode() !== "stack"
  const { stack } = useStackState()
  const isOpen = stack.some(
    (entry) => entry.name === "/computers/$computerId" && entry.params.computerId === computerId,
  )
  return (
    <RowMenu
      overlay="pinned-desktop"
      param={computerId}
      onOpen={() => true}
      row={<SidebarMenuItem />}
      items={<DropdownMenuItem onClick={toggle}>{label}</DropdownMenuItem>}
    >
      <SidebarMenuButton
        tooltip={name}
        isActive={wide && isOpen}
        className={`group-data-popup-open/menu-item:bg-sidebar-accent ${view.status === "online" ? "" : "*:opacity-50"}`}
        render={<Link to={navigator.href("/computers/$computerId", { computerId })} />}
      >
        <ComputerIcon place={place} size={24} />
        <span>{name}</span>
      </SidebarMenuButton>
    </RowMenu>
  )
}
