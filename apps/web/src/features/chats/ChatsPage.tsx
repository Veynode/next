import { useMode } from "@veynode/navigation/react"
import { Button, motion, SidebarContent, SidebarGroup, SidebarMenu, Sticker } from "@veynode/ui"
import { useAtomValue } from "jotai"
import { useEffect } from "react"

import { usePageIsOld } from "../../data/new-page"
import { useNode, useNodes } from "../../data/node"
import { hasUpdate, tooOld } from "../../data/nodes"
import { useAppNavigator } from "../../navigation"
import { unsavedCode } from "../../shell/account"
import { computerUsers } from "../../shell/computer-use"
import { installOffered } from "../../shell/install"
import { later } from "../../shell/later"
import { NavRow } from "../../shell/NavRow"
import { Empty } from "../../shell/Page"
import { newsOf } from "../../shell/reach"
import { hasScheduled, markOf, scheduledOn } from "../../shell/scheduled"
import { StartVeynode, useNeverStarted } from "../../shell/NotConnected"
import { SessionListSkeleton } from "../agents/SessionListSkeleton"
import { Computers } from "../bench/Computers"
import { GlobalRow } from "../bench/GlobalRow"
import { MOVED_TO } from "../../data/hosted"
import { movedSeen } from "./moved-seen"
import { phoneOffered } from "./phone-offered"
import "./chats.css"

/** With what a long list needs, which the first script has no room for. */
const getSessionList = async () => (await import("../agents/SessionList")).SessionList
const SessionList = later(getSessionList, <SessionListSkeleton />)

/** Seldom there. */
const UsedComputers = later(async () => (await import("./UsedComputers")).UsedComputers, null)

const CodeNotice = later(async () => (await import("./CodeNotice")).CodeNotice, null)
/** Counts what runs. Until then its place is there. */
const RunningRow = later(async () => (await import("./RunningRow")).RunningRow, <li className="h-8" />)

const InstallNotice = later(async () => (await import("./InstallNotice")).InstallNotice, null)
const LostNotice = later(async () => (await import("./LostNotice")).LostNotice, null)
const MovedNotice = later(async () => (await import("./MovedNotice")).MovedNotice, null)
const PhoneNotice = later(async () => (await import("./PhoneNotice")).PhoneNotice, null)
const UpdateNotice = later(async () => (await import("./UpdateNotice")).UpdateNotice, null)

/** With `layoutScroll` a chat that is dragged stays under the pointer while the list scrolls. */
const Content = motion.create(SidebarContent)

/**
 * The app's list: the sidebar on a wide screen, the first page on a phone. New, Search, Overview, Tabs, Running,
 * Scheduled, Marketplace and Settings, then the conversations. On a phone four of them float over the foot of the list, in reach of the thumb: Running,
 * Scheduled and Marketplace are at the top of Settings there, and Overview would have the same chats twice. The list there has the computers, and each chat what it said or asks.
 * The sidebar can be folded to its icons, and then has the folders of the conversations
 * (`FoldedFolders`); what has no icon hides, with `group-data-[collapsible=icon]:hidden`.
 */
export function ChatsPage() {
  const navigator = useAppNavigator()
  const { status } = useNode()
  const { places, sessions } = useNodes()
  const pageIsOld = usePageIsOld()
  const hasUpdates = pageIsOld || places.some(hasUpdate)
  const wasOffered = useAtomValue(phoneOffered)
  const wasInstallOffered = useAtomValue(installOffered)
  const isMoved = !useAtomValue(movedSeen) && MOVED_TO !== undefined
  const isUnsaved = useAtomValue(unsavedCode) !== undefined
  // While the computers say what is in it, not after.
  useEffect(() => void getSessionList().catch(() => {}), [])
  // On a wide screen the page beside the list says it.
  const phone = useMode() === "stack"
  const start = useNeverStarted() && phone
  // Also while only another computer has not said yet what it has.
  const coming =
    status === "connecting" ||
    (status === "online" && places.some(({ view }) => view.status === "connecting")) ||
    places.some(({ reach }) => reach === "lapse" || reach === "reconnecting")
  // The chats are in the list as they were last. That one computer of several is away, Overview and its chats say.
  const offline = places.every(({ view }) => view.status !== "online" && view.status !== "connecting")
  const lost = offline
    ? (places.find(({ reach }) => reach === "lapse" || reach === "reconnecting") ??
      places.find(({ view }) => tooOld(view) === "page") ??
      places[0])
    : undefined
  const scheduled = hasScheduled(places) ? markOf(scheduledOn(places)) : undefined
  const pages = (
    <SidebarMenu>
      <NavRow page="/new" to={navigator.href("/new")} icon={<Sticker kind="newChat" size={24} />} label="New" />
      <NavRow overlay="search" icon={<Sticker kind="search" size={24} />} label="Search" />
      {!phone && (
        <NavRow
          page="/overview"
          to={navigator.href("/overview")}
          icon={<Sticker kind="home" size={24} />}
          label="Overview"
        />
      )}
      <GlobalRow />
      {!phone && places.some(({ view }) => view.running) && <RunningRow />}
      {!phone && hasScheduled(places) && (
        <NavRow
          page="/scheduled"
          to={navigator.href("/scheduled")}
          icon={<Sticker kind="calendar" size={24} />}
          label="Scheduled"
          mark={scheduled}
        />
      )}
      {!phone && <NavRow overlay="store" icon={<Sticker kind="store" size={24} />} label="Marketplace" />}
      <NavRow
        page="/settings"
        to={navigator.href("/settings")}
        overlay="settings"
        icon={<Sticker kind="gear" size={24} />}
        label="Settings"
        mark={phone ? scheduled : undefined}
      />
    </SidebarMenu>
  )
  return (
    <div data-slot="chats-page" data-floats={phone || undefined} className="contents">
      {/* The first row sits level with the title of the page beside it. */}
      <Content
        layoutScroll
        className="pt-(--head) pb-(--foot) md:scroll-fade-t md:[--scroll-fade-reveal:1.5rem] md:[--scroll-fade-t-size:1.5rem]"
      >
        {!phone && <SidebarGroup className="pt-1.5">{pages}</SidebarGroup>}
        {phone && !start && places.length > 0 && <Computers places={places} />}
        {sessions.length > 0 ? (
          <SessionList />
        ) : start ? (
          <StartVeynode />
        ) : coming ? (
          <SessionListSkeleton />
        ) : phone ? (
          <Empty
            title={offline ? ((lost && newsOf(lost, true)) ?? "Not connected") : "No chats yet"}
            detail={offline ? undefined : "Start one here, and go on with it on any computer"}
            sticker={offline ? "laptop" : "newChat"}
            state={offline ? "gone" : undefined}
            main
          >
            {!offline && <Button onClick={() => navigator.to("/new")}>New chat</Button>}
          </Empty>
        ) : (
          <p className="grid flex-1 place-items-center text-sm whitespace-nowrap text-muted-foreground group-data-[collapsible=icon]:hidden">
            {offline ? ((lost && newsOf(lost, true)) ?? "Not connected") : "No chats yet"}
          </p>
        )}
      </Content>
      {places.some((place) => computerUsers(place).length > 0) && <UsedComputers />}
      {hasUpdates && <UpdateNotice />}
      {/* One card at a time. */}
      {!hasUpdates && isMoved && !start && status === "online" && <MovedNotice isPhone={phone} />}
      {!hasUpdates && !isMoved && !phone && isUnsaved && status === "online" && <CodeNotice />}
      {!hasUpdates && !isMoved && !phone && !isUnsaved && !wasOffered && status === "online" && <PhoneNotice />}
      {!hasUpdates && !isMoved && phone && !wasInstallOffered && !start && status === "online" && <InstallNotice />}
      {/* One that is too old has the notice above. */}
      {lost && sessions.length > 0 && tooOld(lost.view) !== "computer" && <LostNotice place={lost} canTry={phone} />}
      {phone && <nav data-slot="dock">{pages}</nav>}
    </div>
  )
}
