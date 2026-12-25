import type { Session } from "@veynode/protocol"

import { doingOf } from "../agents/folders"

/** What needs the person, what works, and what was done last. */
type Column = 0 | 1 | 2
/** Its column, and its place there: the lower comes first. */
type Stand = { column: Column; at: number }
export type Stands = ReadonlyMap<string, Stand>

export const NOBODY: Stands = new Map()

/**
 * Who stands where. One that has its place in `before` keeps it, whatever it does since, and one that comes later goes to
 * the end: nothing moves under the person's finger. The very same as before when nobody came.
 */
export function standsOf(sessions: Session[], before: Stands): Stands {
  const coming = sessions.filter(({ id }) => !before.has(id))
  const next = new Map(before)
  for (const session of coming) {
    const { id, asking, updatedAt } = session
    const status = doingOf(session)
    if (status === "waiting") next.set(id, { column: 0, at: asking?.at ?? updatedAt })
    if (status === "running") next.set(id, { column: 1, at: updatedAt })
  }
  // A terminal is never done, and a chat without a title was never begun.
  const finished = coming
    .filter((one) => doingOf(one) === "idle" && one.agent !== undefined && one.title !== "")
    .toSorted((a, b) => b.updatedAt - a.updatedAt)
  const last = Math.max(0, ...[...before.values()].filter(({ column }) => column === 2).map(({ at }) => at + 1))
  finished.forEach(({ id }, nth) => next.set(id, { column: 2, at: last + nth }))
  return next.size === before.size ? before : next
}

/** The chats of each column, one under the other. */
export function columnsOf(sessions: Session[], stands: Stands): [Session[], Session[], Session[]] {
  const columns: [Session[], Session[], Session[]] = [[], [], []]
  const at = ({ id }: Session) => stands.get(id)!.at
  for (const session of sessions) {
    const stand = stands.get(session.id)
    if (stand) columns[stand.column].push(session)
  }
  for (const column of columns) column.sort((a, b) => at(a) - at(b))
  return columns
}
