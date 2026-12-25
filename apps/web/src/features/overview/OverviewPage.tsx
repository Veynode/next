import { usePage } from "@veynode/navigation/react"
import type { Session } from "@veynode/protocol"
import { CheckIcon } from "lucide-react"
import { type ReactNode, useEffect, useState } from "react"

import { useNode, useNodes } from "../../data/node"
import { isHeld, isPlaceHeld, type Place } from "../../data/nodes"
import { NotConnected } from "../../shell/NotConnected"
import { Page } from "../../shell/Page"
import { Computers } from "../bench/Computers"
import { Apps } from "./Apps"
import { ChatCard } from "./ChatCard"
import { keyOf, type Offered, offeredBy, rowOf } from "./offered"
import { columnsOf, NOBODY, standsOf } from "./stands"
import "./overview.css"

const MINUTE = 60_000
/** A computer that has not answered by then may never do. */
const ANSWER_MS = 1500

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
  const count = sessions.filter(({ status }) => status === "waiting").length
  const needs = count === 0 ? "Nothing needs you" : count === 1 ? "1 chat needs you" : `${count} chats need you`
  const column = (title: string, nothing: ReactNode, chats: Session[], hasAsked = false) => (
    <section>
      <h2>{title}</h2>
      {chats.length === 0 ? (
        <p>{nothing}</p>
      ) : (
        <ul data-first={chats === first ? "" : undefined}>
          {chats.map((session) => (
            <ChatCard key={session.id} session={session} now={now} hasAsked={hasAsked} />
          ))}
        </ul>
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
            <Computers places={places} />
            {apps.length > 0 && <Apps apps={apps} />}
            <h2>{needs}</h2>
            <div data-slot="overview-chats">
              {column(needs, <CheckIcon aria-hidden />, waiting, true)}
              {column("Working", "Nothing is running", working)}
              {column("Recently finished", "Nothing is finished yet", finished)}
            </div>
          </div>
        </div>
      )}
    </Page>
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
