import type { Session } from "@veynode/protocol"
import { Link } from "@veynode/navigation/react"

import { nodes, useNode, useNodes } from "../../data/node"
import { NotConnected } from "../../shell/NotConnected"
import { Page } from "../../shell/Page"
import { SessionIcon } from "../agents/SessionIcon"
import { SessionWhere } from "../agents/SessionWhere"
import { StatusMark } from "../agents/StatusMark"
import { whenOf } from "../agents/when"
import { ComputerRows } from "./ComputerRows"
import { useLinkFromOverview } from "./session-link"
import { WaitingList } from "./WaitingList"

/** So many of the chats that are done. The list has the others. */
const FINISHED = 8

/** The overview: the computers, what needs the person, what runs, and what was done last. */
export function OverviewPage() {
  const { status } = useNode()
  const { places } = useNodes()
  // What a chat does now, nobody knows without its node.
  const sessions = places
    .flatMap(({ view }) => (view.status === "online" ? view.sessions : []))
    .toSorted((a, b) => b.createdAt - a.createdAt)
  const waiting = sessions.filter((session) => session.status === "waiting")
  const running = sessions.filter((session) => session.status === "running")
  // A terminal is never done, and a chat without a title was never begun.
  const finished = sessions
    .filter(({ status, agent, title }) => status === "idle" && agent !== undefined && title !== "")
    .toSorted((a, b) => b.updatedAt - a.updatedAt)
    .slice(0, FINISHED)
  return (
    <Page>
      {status !== "online" ? (
        <NotConnected main />
      ) : (
        <div className="mx-auto flex w-full max-w-[calc(48rem+2rem)] flex-col gap-6 px-4 py-4">
          <section>
            <SectionTitle>Computers</SectionTitle>
            <ComputerRows places={places} />
          </section>
          {waiting.length === 0 ? (
            <p className="px-3 text-sm text-muted-foreground max-md:text-base">Nothing needs you</p>
          ) : (
            <section>
              <SectionTitle>Waiting for you</SectionTitle>
              <WaitingList sessions={waiting} />
            </section>
          )}
          <Section title="Working" sessions={running} />
          <Section title="Recently finished" sessions={finished} done />
        </div>
      )}
    </Page>
  )
}

const SectionTitle = ({ children }: { children: string }) => (
  <h2 className="mb-2 px-3 text-sm text-muted-foreground max-md:mb-1 max-md:text-base">{children}</h2>
)

/**
 * `done`: they ask for nothing, so they are quieter, and say when that was. On a phone where and when are under the
 * title, as in the settings: beside it they would leave it little room.
 */
function Section({ title, sessions, done = false }: { title: string; sessions: Session[]; done?: boolean }) {
  const linkTo = useLinkFromOverview()
  if (sessions.length === 0) return null
  return (
    <section>
      <SectionTitle>{title}</SectionTitle>
      <ul className={`flex flex-col ${done ? "" : "gap-1.5"}`}>
        {sessions.map((session) => (
          <li key={session.id}>
            <Link
              to={linkTo(session.id)}
              prepare={session.agent !== undefined}
              className={`flex items-center gap-2 rounded-2xl px-3 py-2.5 text-sm max-md:gap-3 max-md:py-2 ${done ? "hover:bg-muted" : "bg-muted"}`}
              onPointerDown={() => void nodes.of(session.id).node.readAhead(session.id)}
            >
              <span className="grid flex-none place-items-center max-md:size-7 max-md:*:size-6! max-md:[&_[data-slot=spinner]]:size-5">
                {done ? <SessionIcon session={session} size={16} /> : <StatusMark status={session.status} />}
              </span>
              <div className="flex min-w-0 flex-1 items-center gap-2 max-md:flex-col max-md:items-start max-md:gap-0.5">
                <span className="min-w-0 flex-1 truncate font-medium max-md:w-full max-md:flex-none max-md:text-base">
                  {session.title}
                </span>
                <div className="flex max-w-1/2 flex-none items-center gap-2 text-xs text-muted-foreground max-md:max-w-full max-md:text-sm">
                  <SessionWhere session={session} />
                  {done && <span className="flex-none tabular-nums">{whenOf(session.updatedAt)}</span>}
                </div>
              </div>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}
