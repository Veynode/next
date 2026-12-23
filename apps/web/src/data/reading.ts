import type { ReadingPlace } from "@veynode/chat/log"

const places = new Map<string, ReadingPlace["defaultPosition"]>()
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
