import type { Session } from "@veynode/protocol"
import { atom } from "jotai"

/**
 * What was sent to the agent from a page. `isOver`: its turn has ended. `came`: what became of the page then, see
 * `renew` of `LivePage`.
 */
export type Sent = { isOver?: true; came?: "kept" | "asks" | "renewed" }

/** By tab, until the person puts it away: they may go to the chat meanwhile, and the tab goes with its page. */
export const sentAtom = atom<Record<string, Sent | undefined>>({})

/** `queued`: how many prompts wait. Between two turns a session is idle, and still has them to do. */
export function stageOf(
  { status, takeover }: Pick<Session, "status" | "takeover">,
  queued: number,
): "works" | "asks" | "over" {
  if (status === "waiting" || takeover) return "asks"
  return status === "running" || queued > 0 ? "works" : "over"
}
