import type { Timeline } from "@veynode/chat/log"

/** What the agent said last, once it is done: its words after the last thing it did. */
export function lastAnswer({ items, running }: Timeline): string | undefined {
  if (running) return undefined
  // Not what a subagent says to itself.
  const own = items.filter(({ parent }) => parent === undefined)
  const since = own.findLastIndex(({ kind }) => kind === "prompt" || kind === "tool") + 1
  const words = own.slice(since).flatMap((item) => (item.kind === "text" ? [item.text.trim()] : []))
  return words.join("\n\n") || undefined
}
