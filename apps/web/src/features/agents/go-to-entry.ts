import { getDefaultStore } from "jotai"

import { nodes } from "../../data/node"
import { entryAt, openAt } from "../../data/reading"
import { shownItemAtom } from "../bench/use-tasks"

/** Has a chat open at an entry of its log, or goes there in the one that is open. */
export async function goToEntry(sessionId: string, seq: number): Promise<void> {
  const { node } = nodes.of(sessionId)
  const isOpen = node.isOpen(sessionId)
  if (!node.hasEntry(sessionId, seq) || !isOpen) openAt(sessionId, seq)
  await node.readAt(sessionId, seq)
  const id = isOpen ? entryAt(node.session(sessionId).timeline, seq) : undefined
  if (id !== undefined) getDefaultStore().set(shownItemAtom, { sessionId, id })
}
