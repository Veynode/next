import type { Timeline } from "@veynode/chat/log"
import type { FoundMessage } from "@veynode/protocol"

/** Where to begin: the last one up to that entry of the log, or else the newest. -1 when nothing was found. */
export function beginAt(found: FoundMessage[], upTo: number): number {
  const at = found.findLastIndex(({ seq }) => seq <= upTo)
  return at < 0 ? found.length - 1 : at
}

/** The next one, or the one before. After the last comes the first. */
export const stepFrom = (count: number, at: number, by: 1 | -1): number => (at + by + count) % count

type Lines = { top: number; bottom: number }

/** Of the places in a message, the next one that is out of view on that side. */
export function outOfView(places: Lines[], view: Lines, by: 1 | -1): number | undefined {
  let next: number | undefined
  for (const [i, { top, bottom }] of places.entries()) {
    // Not drawn, as in what is folded.
    if (bottom <= top) continue
    const best = next === undefined ? undefined : places[next]!
    if (by === 1 ? bottom > view.bottom && !(best && best.top <= top) : top < view.top && !(best && best.top >= top))
      next = i
  }
  return next
}

/** What was said last, and is complete: another one when there is more to find. */
export function lastSaid({ items, running }: Timeline): string {
  const last = items.findLast(
    (item, i) =>
      item.parent === undefined &&
      (item.kind === "prompt" ||
        (item.kind === "question" && item.answer !== undefined) ||
        (item.kind === "text" && !(running && i === items.length - 1))),
  )
  return last ? last.id : ""
}
