import { type Session, tabOfTakeover } from "@veynode/protocol"

import type { NodeView } from "../../data/node-view"

/** The chat in whose page a session is. */
export const chatOf = ({ id, parentSessionId }: Session): string => parentSessionId ?? id

/**
 * Whose agent wants the person to do something on the screen of its computer: that in the page of `chat` before any
 * other. Also one that is in no list, such as the run of a scheduled task.
 */
export function asksOnScreen({ sessions, sides }: Pick<NodeView, "sessions" | "sides">, chat?: string) {
  const all = [...sessions, ...sides].filter(({ takeover }) => takeover && !tabOfTakeover(takeover))
  return all.find((one) => chatOf(one) === chat) ?? all[0]
}
