import type { Session, SessionStatus } from "@veynode/protocol"

import type { Place } from "../../data/nodes"
import { folderName, NO_FOLDER } from "./folder-name"

/** A folder of a computer, with the chats that work in it. There is always one. */
export type Folder = { key: string; place: Place; inside: Session[] }

/** Each session without a folder has one of its own; to the person they are together. */
export const keyOf = ({ id }: Place, { cwd, noFolder }: Session): string => `${id ?? ""} ${noFolder ? NO_FOLDER : cwd}`

/** What the chats of a folder do, as far as the person has to know it: one that waits for them comes first. */
export function statusOf({ place, inside }: Folder): SessionStatus {
  if (place.view.status !== "online") return "idle"
  const all = inside.map(({ status }) => status)
  return (["waiting", "running"] as const).find((status) => all.includes(status)) ?? "idle"
}

export const nameOf = ({ inside: [first] }: Folder): string => (first!.noFolder ? NO_FOLDER : folderName(first!.cwd))
