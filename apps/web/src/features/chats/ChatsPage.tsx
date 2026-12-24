import { useMode } from "@veynode/navigation/react"
import { motion, SidebarContent, SidebarFooter, SidebarGroup, SidebarMenu, Sticker } from "@veynode/ui"

import { useNode, useNodes } from "../../data/node"
import { useAppNavigator } from "../../navigation"
import { computerUser } from "../../shell/computer-use"
import { ComputerUseNotice } from "../../shell/ComputerUseNotice"
import { later } from "../../shell/later"
import { NavRow } from "../../shell/NavRow"
import { StartVeynode, useNeverStarted } from "../../shell/NotConnected"
import { useOpenSession } from "../agents/session-link"
import { SessionListSkeleton } from "../agents/SessionListSkeleton"
import { Computers } from "../bench/Computers"
import { GlobalRow } from "../bench/GlobalRow"

/** With what a long list needs, which the first script has no room for. */
const SessionList = later(async () => (await import("../agents/SessionList")).SessionList, <SessionListSkeleton />)

/** With `layoutScroll` a chat that is dragged stays under the pointer while the list scrolls. */
const Content = motion.create(SidebarContent)

/**
 * The app's list: the sidebar on a wide screen, the first page on a phone. New, Overview, Tabs, Store and Settings,
 * then the conversations. A phone has no Overview: the same chats would be there twice. Its list has the computers, and each chat
 * what it said or asks. The sidebar can be folded to its icons, and then has the folders of the conversations
 * (`FoldedFolders`); what has no icon hides, with `group-data-[collapsible=icon]:hidden`.
 */
export function ChatsPage() {
  const navigator = useAppNavigator()
  const { status } = useNode()
  const { places, sessions } = useNodes()
  // On a wide screen the page beside the list says it.
  const phone = useMode() === "stack"
  const start = useNeverStarted() && phone
  // That chat's own page says it, when it is beside the list.
  const open = useOpenSession()
  const used = places.filter((place) => {
    const user = computerUser(place)
    return user && (phone || user.sessionId !== open)
  })
  // Also while only another computer has not said yet what it has.
  const coming =
    status === "connecting" || (status === "online" && places.some(({ view }) => view.status === "connecting"))
  // The chats are in the list as they were last. That one computer of several is away, Overview and its chats say.
  const offline = places.every(({ view }) => view.status !== "online" && view.status !== "connecting")
  return (
    <>
      {/* The first row sits level with the title of the page beside it. */}
      <Content layoutScroll className="pt-[var(--stack-inset-top,0px)] pb-[var(--stack-inset-bottom,0px)]">
        <SidebarGroup className="pt-1.5 max-md:pt-4">
          <SidebarMenu>
            <NavRow page="/new" to={navigator.href("/new")} icon={<Sticker kind="newChat" size={24} />} label="New" />
            {!phone && (
              <NavRow
                page="/overview"
                to={navigator.href("/overview")}
                icon={<Sticker kind="home" size={24} />}
                label="Overview"
              />
            )}
            <GlobalRow />
            <NavRow overlay="store" icon={<Sticker kind="store" size={24} />} label="Store" />
            <NavRow
              page="/settings"
              to={navigator.href("/settings")}
              overlay="settings"
              icon={<Sticker kind="gear" size={24} />}
              label="Settings"
            />
          </SidebarMenu>
        </SidebarGroup>
        {phone && !start && places.length > 0 && <Computers places={places} />}
        {sessions.length > 0 ? (
          <SessionList />
        ) : start ? (
          <StartVeynode />
        ) : coming ? (
          <SessionListSkeleton />
        ) : (
          <p className="grid flex-1 place-items-center text-sm whitespace-nowrap text-muted-foreground group-data-[collapsible=icon]:hidden">
            {offline ? "Not connected" : "No chats yet"}
          </p>
        )}
      </Content>
      {used.length > 0 && (
        <SidebarFooter className="flex-none px-2 pb-[calc(8px+var(--stack-inset-bottom,0px))] group-data-[collapsible=icon]:hidden">
          {used.map((place) => (
            <ComputerUseNotice key={place.id ?? ""} place={place} />
          ))}
        </SidebarFooter>
      )}
      {offline && sessions.length > 0 && (
        <SidebarFooter
          role="status"
          className="flex-none px-4 pb-[calc(12px+var(--stack-inset-bottom,0px))] text-sm text-muted-foreground group-data-[collapsible=icon]:hidden"
        >
          Not connected
        </SidebarFooter>
      )}
    </>
  )
}
