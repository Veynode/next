import type { Session } from "@veynode/protocol"
import { Sticker } from "@veynode/ui"

import { AgentIcon } from "../../shell/AgentIcon"
import { lookOf } from "../../shell/look"

/** A chat has its agent's mark, a terminal the icon it was given. `flat` is as a `Sticker` has it. */
export function SessionIcon({ session, size, flat }: { session: Session; size: number; flat?: boolean }) {
  if (session.agent !== undefined) return <AgentIcon agent={session.agent} size={size} />
  return <Sticker {...lookOf(session.icon, "terminal")} size={size} flat={flat} />
}
