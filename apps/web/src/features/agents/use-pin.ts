import { PINS_SINCE, type Session } from "@veynode/protocol"

import { usePlace } from "../../data/node"
import { tell } from "../../shell/tell"

/** Keeps a chat at the top of the list, or lets it go. Undefined where that cannot be. */
export function usePin(session: Session | undefined) {
  const { node, view } = usePlace(session?.id ?? "")
  if (!session || session.parentSessionId !== undefined || session.archivedAt !== undefined) return undefined
  if (view.status !== "online" || view.protocol < PINS_SINCE) return undefined
  const pinned = session.pinnedAt !== undefined
  return {
    isPinned: pinned,
    change: () =>
      void node
        .request("session/pin", { sessionId: session.id, pinned: !pinned })
        .catch((error: unknown) => tell(error as Error)),
  }
}
