import type { Session } from "@veynode/protocol"

/** Of the chats that wait for the person, the one after this one: who has waited longest comes first, and it goes round. */
export function nextWaiting(sessions: Session[], open: string | undefined): string | undefined {
  const since = ({ asking, updatedAt }: Session) => asking?.at ?? updatedAt
  const ids = sessions
    .filter(({ status }) => status === "waiting")
    .toSorted((a, b) => since(a) - since(b))
    .map(({ id }) => id)
  const next = ids[(ids.indexOf(open ?? "") + 1) % ids.length]
  return next === open ? undefined : next
}
