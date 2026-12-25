import type { ReadingPlace, Timeline } from "@veynode/chat/log"

type Position = NonNullable<ReadingPlace["defaultPosition"]>

/** `seq`: it is where the reader wants to go, and not where they were. */
const places = new Map<string, Position & { seq?: number }>()
const away = new Set<string>()

/** Whether the reader is not at the end of a session, or was not when they left it: what they read there stays. */
export const isFurtherUp = (sessionId: string): boolean => away.has(sessionId) || places.has(sessionId)

/** Where the reader came to rest last in a session. Undefined: at its end. */
export const placeOf = (sessionId: string): ReadingPlace["defaultPosition"] => places.get(sessionId)

/**
 * Where the reader was in a session that is not at its end, for its transcript: a page goes when the person opens
 * another one. It stays until the browser's page is closed or loaded again. `onEnd`: they are back at the end.
 */
export function readingPlace(sessionId: string, onEnd?: () => void): ReadingPlace {
  const moved = () => isFurtherUp(sessionId) || onEnd?.()
  return {
    defaultPosition: placeOf(sessionId),
    onPositionChange: (position) => {
      if (position) places.set(sessionId, position)
      else places.delete(sessionId)
      moved()
    },
    onAtEndChange: (atEnd) => {
      if (atEnd) away.delete(sessionId)
      else away.add(sessionId)
      moved()
    },
  }
}

/** Below the title bar, with a little of what is before it. */
const TOP = 96

/** Where a session is to open: at this entry of its log. Returns what takes that back, unless they are elsewhere by then. */
export function openAt(sessionId: string, seq: number): () => void {
  const [before, place] = [places.get(sessionId), { key: String(seq), top: TOP, seen: undefined, seq }]
  places.set(sessionId, place)
  return () => {
    if (places.get(sessionId) !== place) return
    if (before) places.set(sessionId, before)
    else places.delete(sessionId)
  }
}

/** What was said with this entry: that may be a piece in the middle of it. */
export const entryAt = ({ items }: Timeline, seq: number): string | undefined =>
  items.findLast(
    (item) =>
      item.seq <= seq &&
      item.parent === undefined &&
      (item.kind === "text" || item.kind === "prompt" || item.kind === "question"),
  )?.id

/** Where it opens, once its log is here. */
export function opensAt(sessionId: string, timeline: Timeline): ReadingPlace["defaultPosition"] {
  const place = places.get(sessionId)
  if (place?.seq === undefined) return place
  const { seq, ...position } = place
  return { ...position, key: entryAt(timeline, seq) ?? position.key }
}
