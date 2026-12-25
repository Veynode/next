import { usePage } from "@veynode/navigation/react"
import type { Session } from "@veynode/protocol"
import { heightSample, VirtualList } from "@veynode/virtual-list"
import { CheckIcon, PlusIcon } from "lucide-react"
import { type ReactNode, useEffect, useState } from "react"

import { useNode, useNodes } from "../../data/node"
import { isHeld, isPlaceHeld, type Place } from "../../data/nodes"
import { useAppNavigator } from "../../navigation"
import { useOnlyControlled } from "../../shell/account"
import { NotConnected } from "../../shell/NotConnected"
import { Page } from "../../shell/Page"
import { Computers } from "../bench/Computers"
import { Apps } from "./Apps"
import { CARD, ChatCard } from "./ChatCard"
import { keyOf, type Offered, offeredBy, rowOf } from "./offered"
import { columnsOf, needsPerson, NOBODY, standsOf } from "./stands"
import "./overview.css"

const MINUTE = 60_000
/** A computer that has not answered by then may never do. */
const ANSWER_MS = 1500
/** So many computers stand side by side. While there are fewer, the next one has its place there. */
const IN_A_ROW = 3

/** All chats are as high as this one. */
const samples = {
  chat: heightSample(
    <div data-slot={CARD.row}>
      <div data-slot={CARD.chat} />
    </div>,
  ),
}

/**
 * The overview: the computers and their Apps, what needs the person, what works, and what was done last. A phone has the
 * computers and what the chats say in its list, and not this page.
 */
export function OverviewPage() {
  const isThere = isHeld(useNode())
  const { places } = useNodes()
  // What a chat does now, nobody knows without its node.
  const sessions = places
    .flatMap((place) => (isPlaceHeld(place) ? place.view.sessions : []))
    .filter(({ archivedAt }) => archivedAt === undefined)
  const isSettled = useSettled(places.some(({ view }) => view.status === "connecting"))
  const [waiting, working, finished] = useColumns(sessions, isSettled)
  const apps = useApps(places, isSettled)
  const now = useNow()
  const first = [waiting, working, finished].find((chats) => chats.length > 0)
  const count = sessions.filter(needsPerson).length
  const needs = count === 0 ? "Nothing needs you" : count === 1 ? "1 chat needs you" : `${count} chats need you`
  const column = (title: string, nothing: ReactNode, chats: Session[], hasAsked = false) => (
    <section>
      <h2>{title}</h2>
      {chats.length === 0 ? (
        <p>{nothing}</p>
      ) : (
        <div data-first={chats === first ? "" : undefined}>
          <VirtualList
            items={chats.map((session) => ({ id: session.id, session, now, hasAsked }))}
            samples={samples}
            height={(_chat, _width, by) => by.chat}
          >
            {({ id: _id, ...chat }) => <ChatCard {...chat} />}
          </VirtualList>
        </div>
      )}
    </section>
  )
  return (
    <Page broad>
      {!isThere ? (
        <NotConnected main />
      ) : (
        <div data-slot="overview">
          <div>
            <Computers places={places}>{places.length < IN_A_ROW && <NextComputer />}</Computers>
            {apps.length > 0 && <Apps apps={apps} />}
            <h2>{needs}</h2>
            <div data-slot="overview-chats">
              {column(needs, count === 0 ? <CheckIcon aria-hidden /> : "In the other columns", waiting, true)}
              {column("Working", "Nothing is running", working)}
              {column("Finished", "Nothing is finished yet", finished)}
            </div>
          </div>
        </div>
      )}
    </Page>
  )
}

/** The place of the computer that comes next, with the way to add it. */
function NextComputer() {
  const navigator = useAppNavigator()
  if (useOnlyControlled()) return null
  return (
    <li data-slot="computer">
      <button type="button" data-part="screen" data-empty onClick={() => navigator.openOverlay("computer")}>
        <span>
          <PlusIcon aria-hidden />
          Add a computer
        </span>
      </button>
    </li>
  )
}

/** The page is seen, and the computers have answered. From then on, until it is left, nothing on it moves. */
function useSettled(isConnecting: boolean): boolean {
  const { active } = usePage()
  const [isLate, setLate] = useState(false)
  useEffect(() => {
    if (!active) return
    const timer = setTimeout(() => setLate(true), ANSWER_MS)
    return () => {
      clearTimeout(timer)
      setLate(false)
    }
  }, [active])
  return active && (isLate || !isConnecting)
}

/** The row of Apps. Each stays where it is once the page is settled. */
function useApps(places: Place[], isSettled: boolean): Offered[] {
  const [kept, setKept] = useState<Offered[]>()
  const now = offeredBy(places)
  // Before the first computer answers there are no chats either that a row would move.
  const hasBegun = kept !== undefined || places.some(({ view }) => view.status === "online")
  const row = isSettled && hasBegun ? rowOf(now, kept) : undefined
  if (row !== kept) setKept(row)
  return row?.map((one) => now.find((other) => keyOf(other) === keyOf(one)) ?? one) ?? now
}

/** The chats of each column. Who stands where stays so once it is settled: what changes then, changes in its place. */
function useColumns(sessions: Session[], isSettled: boolean) {
  const [kept, setKept] = useState(NOBODY)
  const stands = standsOf(sessions, isSettled ? kept : NOBODY)
  const next = isSettled ? stands : NOBODY
  if (next !== kept) setKept(next)
  return columnsOf(sessions, stands)
}

/** The time, by the minute. */
function useNow(): number {
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), MINUTE)
    return () => clearInterval(timer)
  }, [])
  return now
}
