import { getDefaultStore } from "jotai"

import { nodes } from "../../../data/node"
import { entryAt, openAt } from "../../../data/reading"
import { type ShownItem, shownItemAtom } from "../use-tasks"

/** The row of a message, by the entry it begins with. Undefined while that part of the log is not here. */
export function rowOfEntry(sessionId: string, seq: number): string | undefined {
  const { node } = nodes.of(sessionId)
  return node.hasEntry(sessionId, seq) ? entryAt(node.session(sessionId).timeline, seq) : undefined
}

/**
 * Has a chat open at an entry of its log, or goes there in the one that is open: to its middle, or to a `place` in it.
 */
export async function goToEntry(sessionId: string, seq: number, place?: ShownItem["place"]): Promise<void> {
  const { node } = nodes.of(sessionId)
  const isOpen = node.isOpen(sessionId)
  if (!node.hasEntry(sessionId, seq) || !isOpen) openAt(sessionId, seq)
  await node.readAt(sessionId, seq)
  const id = isOpen ? rowOfEntry(sessionId, seq) : undefined
  if (id !== undefined) getDefaultStore().set(shownItemAtom, { sessionId, id, place })
}
