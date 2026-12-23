import type { Place } from "./wire"

type Size = { width: number; height: number }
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
 * A part of the picture by itself, as large as the frame lets it, or `zoom` times that. `at`, a place in the picture, is
 * `from` px from the frame's corner, as far as the part goes. `room`: what the frame is without the keyboard, whose
 * words should not get smaller with it. `menu`: is seen as well, also where it stands out of the part.
 */
export function lookInto(
  frame: Size,
  room: Size,
  picture: Size,
  part: Place & Size,
  zoom: number,
  at: Place,
  from: Place,
  menu?: Place & Size,
): View {
  const [width, height] = [part.width * picture.width, part.height * picture.height]
  const scale = wholeScale(room, { width, height }) * zoom
  const corner = (space: number, length: number, start: number, wanted: number, over?: [number, number]) => {
    const size = length * scale
    // What is smaller than the frame is in its middle.
    const edge = size <= space ? (space - size) / 2 : Math.max(space - size, Math.min(0, wanted + start * scale))
    const corner = edge - start * scale
    if (!over) return corner
    const [first, last] = over.map((place) => place * scale) as [number, number]
    // Its beginning, if there is not room for all of it.
    return Math.max(-first, Math.min(space - last, corner))
  }
  return {
    scale,
    left: corner(
      frame.width,
      width,
      part.x * picture.width,
      from.x - at.x * picture.width * scale,
      menu && [menu.x * picture.width, (menu.x + menu.width) * picture.width],
    ),
    top: corner(
      frame.height,
      height,
      part.y * picture.height,
      from.y - at.y * picture.height * scale,
      menu && [menu.y * picture.height, (menu.y + menu.height) * picture.height],
    ),
  }
}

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
