import { type ChosenIcon, type Config, defaultConfig, type FolderIcons, type Session } from "@veynode/protocol"

import { KEPT_AS } from "./hosted"

/** What the lists show of a computer and its chats. */
export type KeptChats = {
  sessions: Session[]
  folderIcons: FolderIcons
  /** Only the icon and the name in it are kept. */
  config: Config
  hasDesktop: boolean | undefined
}

/** Where those of a computer are in `localStorage`, by its id. */
const PREFIX = `${KEPT_AS}chats-`

/**
 * The chats of the other computers as each said them last, in this browser: so they are in the list of a page that is
 * loaded while their computer is away. Storage may be off or full. Then they are not.
 */
export const keptChats = {
  of(computerId: string): KeptChats {
    try {
      return read(JSON.parse(localStorage.getItem(PREFIX + computerId) ?? "null"))
    } catch {
      return read(null)
    }
  },

  /** What a chat does is left out: nobody knows that while its computer is away. */
  keep(computerId: string, { sessions, folderIcons, config: { icon, name }, hasDesktop }: KeptChats): void {
    const rows = sessions.map(
      ({ id, agent, cwd, noFolder, title, icon, createdAt, endedAt, archivedAt, pinnedAt, startedBy }) => ({
        id,
        agent,
        cwd,
        noFolder,
        title,
        icon,
        createdAt,
        endedAt,
        archivedAt,
        pinnedAt,
        startedBy,
      }),
    )
    try {
      localStorage.setItem(PREFIX + computerId, JSON.stringify({ sessions: rows, folderIcons, icon, name, hasDesktop }))
    } catch {
      // As it was before.
    }
  },

  /** Forgets those of every other computer. */
  only(computerIds: string[]): void {
    try {
      const wanted = new Set(computerIds.map((id) => PREFIX + id))
      for (const key of Object.keys(localStorage))
        if (key.startsWith(PREFIX) && !wanted.has(key)) localStorage.removeItem(key)
    } catch {
      // There are none.
    }
  },
}

/** It may be anything, such as what another version of Veynode has written. */
function read(saved: unknown): KeptChats {
  const { sessions, folderIcons, icon, name, hasDesktop } = (saved ?? {}) as Record<string, unknown>
  return {
    sessions: (Array.isArray(sessions) ? (sessions as unknown[]) : []).flatMap((one): Session[] => {
      const row = (one ?? {}) as Session
      const isRow = [row.id, row.cwd, row.title].every((text) => typeof text === "string")
      return isRow && typeof row.createdAt === "number" ? [{ ...row, status: "idle", updatedAt: row.createdAt }] : []
    }),
    folderIcons: folderIcons && typeof folderIcons === "object" ? (folderIcons as FolderIcons) : {},
    config: {
      ...defaultConfig,
      ...(icon && typeof icon === "object" ? { icon: icon as ChosenIcon } : {}),
      ...(typeof name === "string" && { name }),
    },
    hasDesktop: typeof hasDesktop === "boolean" ? hasDesktop : undefined,
  }
}
