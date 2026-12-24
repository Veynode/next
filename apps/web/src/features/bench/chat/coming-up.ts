import type { ShownItem } from "@veynode/chat/log"
import type { StackState } from "@veynode/navigation"
import type { BenchTab } from "@veynode/protocol"

import { isBench } from "../../../navigation"

/** By session, what came up beside it last by itself: what the agent showed, or the tab with what it used. */
export const cameUp = new Map<string, ShownItem | string>()

/**
 * Whether something may come up beside the talk by itself: not over what the person looks at there, and not while they
 * write. `isAnew`: also where they have closed the bench since something came up.
 */
export function mayComeUp(
  sessionId: string,
  tabs: BenchTab[],
  { stack, search }: StackState,
  isAnew: boolean,
): boolean {
  if (isWriting()) return false
  const before = cameUp.get(sessionId)
  if (!stack.some(isBench)) return isAnew || before === undefined
  const id = new URLSearchParams(search).get("tab")
  // It may be gone meanwhile, as another one of the same App has come.
  if (id !== null && id === before) return true
  const front = tabs.find((tab) => tab.id === id)
  return front !== undefined && (front.kind === "blank" || (typeof before === "object" && isOf(front, before)))
}

const isOf = (tab: BenchTab, { path, url }: ShownItem) =>
  (tab.kind === "file" && tab.path === path) || (tab.kind === "web" && url !== undefined && isSameSite(tab.url, url))

const isSameSite = (one: string, other: string) =>
  URL.canParse(one) && URL.canParse(other) && new URL(one).origin === new URL(other).origin

function isWriting(): boolean {
  const at = document.activeElement
  if (at instanceof HTMLTextAreaElement || at instanceof HTMLInputElement) return at.value !== ""
  return at instanceof HTMLElement && at.isContentEditable && at.textContent !== ""
}
