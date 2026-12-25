import { EDITS_SINCE, type Session } from "@veynode/protocol"

import { usePlace } from "../../data/node"
import { sessionPages, useAppNavigator } from "../../navigation"
import { tell } from "../../shell/tell"

/** Begins a chat that has all of this one, and goes there. Undefined for a terminal and a side chat. */
export function useDuplicate(session: Session | undefined) {
  const { node, view } = usePlace(session?.id ?? "")
  const navigator = useAppNavigator()
  if (session?.agent === undefined || session.parentSessionId !== undefined) return undefined
  if (view.status !== "online" || view.protocol < EDITS_SINCE) return undefined
  return {
    /** What it says now would be cut off in the middle. */
    isBusy: session.status !== "idle",
    start: () =>
      void node.request("session/branch", { sessionId: session.id }).then(
        ({ session: { id } }) => navigator.to(sessionPages.session, { sessionId: id }),
        (error: unknown) => tell(error as Error),
      ),
  }
}
