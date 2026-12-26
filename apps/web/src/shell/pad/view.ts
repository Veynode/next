/** On a picture, from 0 to 1 on each side. */
export type Place = { x: number; y: number }
export type Size = { width: number; height: number }
/** How large the picture is drawn (1: one px for each of its own) and where its corner is, in px of its frame. */
export type View = { scale: number; left: number; top: number }

/** The pointer keeps this share of the frame between itself and each edge, as long as the picture goes on there. */
const MARGIN = 0.25

const ratios = (frame: Size, picture: Size) => [frame.width / picture.width, frame.height / picture.height] as const
/** The scale at which all of it is seen. */
export const wholeScale = (frame: Size, picture: Size) => Math.min(...ratios(frame, picture))
/** The scale at which it leaves nothing of the frame empty. */
export const fullScale = (frame: Size, picture: Size) => Math.max(...ratios(frame, picture))

/**
 * The part of the picture to show, so that the pointer is seen. It moves only as far as it has to; when the scale
 * changes, the pointer stays where it is.
 */
export function lookAt(frame: Size, picture: Size, at: Place, scale: number, last?: View): View {
  const least = wholeScale(frame, picture)
  const now = Math.max(least, Math.min(scale, Math.max(1, fullScale(frame, picture))))
  const corner = (room: number, length: number, part: number, before: number | undefined) => {
    const size = length * now
    if (size <= room) return (room - size) / 2
    const pointer = before === undefined || !last ? room / 2 : before + part * length * last.scale
    const seen = Math.max(room * MARGIN, Math.min(room * (1 - MARGIN), pointer))
    return Math.max(room - size, Math.min(0, seen - part * size))
  }
  return {
    scale: now,
    left: corner(frame.width, picture.width, at.x, last?.left),
    top: corner(frame.height, picture.height, at.y, last?.top),
  }
}

export type Box = { x: number; y: number; width: number; height: number }

/** What of the picture is seen: `part` in px of its own, and `place` in px of the frame. Without a view all of it is. */
export function seenOf(frame: Size, picture: Size, view: View | undefined): { part: Box; place: Box } {
  const scale = view?.scale ?? wholeScale(frame, picture)
  const along = (room: number, length: number, corner = (room - length * scale) / 2) => {
    const from = Math.max(0, corner)
    return { from, size: Math.min(room, corner + length * scale) - from, start: (from - corner) / scale }
  }
  const [x, y] = [along(frame.width, picture.width, view?.left), along(frame.height, picture.height, view?.top)]
  return {
    part: { x: x.start, y: y.start, width: x.size / scale, height: y.size / scale },
    place: { x: x.from, y: y.from, width: x.size, height: y.size },
  }
}
