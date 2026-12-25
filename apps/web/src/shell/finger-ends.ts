/**
 * Tells when the fingers have left some surfaces, each once. A phone does not always tell the surface that a finger has
 * left, and one that is thought to be there still makes a pinch of the next: so whoever hears of it first ends it.
 * `cancelled`: it was taken away, and is not to count as a tap.
 */
export function fingerEnds(surfaces: HTMLElement[], left: (id: number, cancelled: boolean, e: Event) => void) {
  /** Those that are down, with the surface each is on. */
  const there = new Map<number, { surface: EventTarget | null; type: string }>()
  const leave = (id: number, cancelled: boolean, e: Event) => {
    if (there.delete(id)) left(id, cancelled, e)
  }
  const ended = (e: PointerEvent) => leave(e.pointerId, e.type === "pointercancel", e)
  const released = (e: PointerEvent) => void (e.target === e.currentTarget && leave(e.pointerId, true, e))
  const touchEnded = (e: TouchEvent) => {
    const surface = e.currentTarget as HTMLElement
    if ([...e.touches].some(({ target }) => surface.contains(target as Node))) return
    for (const [id, one] of there)
      if (one.surface === surface && one.type === "touch") leave(id, e.type === "touchcancel", e)
  }
  document.addEventListener("pointerup", ended, true)
  document.addEventListener("pointercancel", ended, true)
  for (const surface of surfaces) {
    surface.addEventListener("lostpointercapture", released)
    surface.addEventListener("touchend", touchEnded)
    surface.addEventListener("touchcancel", touchEnded)
  }
  return {
    /** A pointer that counts as a finger has come down on one of them. */
    down(e: PointerEvent) {
      // It is the only one of its kind, so nobody has told that those before it have left.
      if (e.isPrimary) for (const [id, { type }] of there) if (type === e.pointerType) leave(id, true, e)
      there.set(e.pointerId, { surface: e.currentTarget, type: e.pointerType })
    },
    /** Nobody listens any more. */
    end() {
      document.removeEventListener("pointerup", ended, true)
      document.removeEventListener("pointercancel", ended, true)
      for (const surface of surfaces) {
        surface.removeEventListener("lostpointercapture", released)
        surface.removeEventListener("touchend", touchEnded)
        surface.removeEventListener("touchcancel", touchEnded)
      }
    },
  }
}
