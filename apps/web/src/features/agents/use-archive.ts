import type { Session } from "@veynode/protocol"
import { toast } from "@veynode/ui"

import { nodes, usePlace } from "../../data/node"
import { connected } from "../../shell/connected"
import { tell } from "../../shell/tell"
import { useLeaveSession } from "./session-link"

/** The first version that archives a chat. */
const ARCHIVE_SINCE = 47

export const isArchived = ({ archivedAt }: Session): boolean => archivedAt !== undefined

async function archive({ id }: Session, archived: boolean): Promise<boolean> {
  const { node: there } = nodes.of(id)
  if (!connected(there)) return false
  try {
    await there.request("session/archive", { sessionId: id, archived })
    return true
  } catch (error) {
    tell(error as Error)
    return false
  }
}

export const unarchive = (session: Session): void => void archive(session, false)

/** Puts a chat away, or takes it back. Undefined for a terminal, whose shell goes on, and on an older computer. */
export function useArchive(session: Session | undefined) {
  const { view } = usePlace(session?.id ?? "")
  const leave = useLeaveSession()
  if (session?.agent === undefined || view.protocol < ARCHIVE_SINCE) return undefined
  if (isArchived(session)) return { isArchived: true, isBusy: false, change: () => unarchive(session) }
  return {
    isArchived: false,
    /** It works, or waits for the person: that has to be seen. */
    isBusy: session.status !== "idle" || session.takeover !== undefined,
    change: () =>
      void archive(session, true).then((isDone) => {
        if (!isDone) return
        leave(session.id)
        toast.undo(
          "Chat archived",
          () => unarchive(session),
          () => {},
          { sticker: "cards", detail: session.title },
        )
      }),
  }
}
