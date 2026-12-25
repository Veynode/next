import type { Session } from "@veynode/protocol"

import { folderName, NO_FOLDER } from "./folder-name"
import { endOf, type Folder } from "./folders"

/** The key of the chats that are pinned, which are together as those of a folder are. */
export const PINNED = "pinned"

/** Those that are pinned, with what they began in the same folder. `under`: as in the folder. */
export const pinnedOf = (inside: Session[], under: ReadonlyMap<string, string>): Set<string> => {
  const own = new Set(inside.flatMap(({ id, pinnedAt }) => (pinnedAt === undefined ? [] : [id])))
  return new Set(inside.flatMap(({ id }) => (own.has(id) || own.has(under.get(id) ?? "") ? [id] : [])))
}

/** When a chat came into its list: it is behind those that came later. A pinned one stays where it is when it works. */
export const cameAt = (key: string, session: Session): number =>
  (key === PINNED ? session.pinnedAt : undefined) ?? endOf(session)

export const nameOf = ({ key, inside: [first] }: Folder): string =>
  key === PINNED ? "Pinned" : first!.noFolder ? NO_FOLDER : folderName(first!.cwd)
