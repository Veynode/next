import type { Session, SessionStatus } from "@veynode/protocol"

import type { Place } from "../../data/nodes"
import { folderName, NO_FOLDER } from "./folder-name"

/**
 * A folder of a computer, with the chats that work in it. There is always one. `under`: those that an agent began in
 * another chat of the folder, with that one. What those began in turn is under the same.
 */
export type Folder = { key: string; place: Place; inside: Session[]; under: ReadonlyMap<string, string> }

export function underIn(inside: ReadonlyMap<string, Session>): ReadonlyMap<string, string> {
  const under = new Map<string, string>()
  for (const { id, startedBy } of inside.values()) {
    let top = startedBy === undefined ? undefined : inside.get(startedBy)
    for (let next = top; next && next.id !== id; next = inside.get(next.startedBy ?? "")) top = next
    if (top) under.set(id, top.id)
  }
  return under
}

/** Each session without a folder has one of its own; to the person they are together. */
export const keyOf = ({ id }: Place, { cwd, noFolder }: Session): string => `${id ?? ""} ${noFolder ? NO_FOLDER : cwd}`

/** What a chat does, as a list shows it: it still works while something of its own does in the background. */
export const doingOf = ({ status, background }: Session): SessionStatus =>
  status === "idle" && background ? "running" : status

/** When a chat was last done. One that never was has when it began: that stays as it is while it works. */
export const endOf = ({ endedAt, createdAt }: Session): number => endedAt ?? createdAt

/** What the chats of a folder do, as far as the person has to know it: one that waits for them comes first. */
export function statusOf({ place, inside }: Pick<Folder, "place" | "inside">): SessionStatus {
  if (place.view.status !== "online") return "idle"
  const all = inside.map(doingOf)
  return (["waiting", "running"] as const).find((status) => all.includes(status)) ?? "idle"
}

export const nameOf = ({ inside: [first] }: Folder): string => (first!.noFolder ? NO_FOLDER : folderName(first!.cwd))
