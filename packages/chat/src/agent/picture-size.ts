import { pictureSize, type Size } from "@veynode/protocol"

import type { Picture } from "./timeline"

/**
 * How pictures are laid out, as Claude's app does it. Those a person sent stand side by side at their side: one alone is
 * up to 480 by 320 px, several are 120 px high. One or two of the agent's are as high as each other and fill the width,
 * and more are tiles in two or three columns. The styles for it are in styles.css, by the same numbers.
 */
const ALONE = { width: 480, height: 320, least: 120 }
const SEVERAL = { width: 288, height: 120, least: 80 }
const SENT_GAP = 8

const GAP = 12
const TILE = 200
const LEAST_HEIGHT = 72
const MOST_HEIGHT = 400
/** Beside a wide one, one that is high and narrow would have next to nothing: it is so much wide at least. */
const LEAST_WIDTH = 48

/** Of what nobody knows the size of: one that was sent has a small room, and one of the agent's fills its tile. */
export const UNKNOWN = { sent: { width: 120, height: 120 }, made: { width: 800, height: 600 } }

/** How large it is, as far as that is known. */
export function ownSize({ data, named }: Picture): Size | undefined {
  if (!named) return pictureSize(data)
  const { width, height } = named
  return width && height ? { width, height } : undefined
}

/** How large it is in px, on a screen with so many pixels for each. Undefined if that is not known. */
export function sizeAt(picture: Picture, density: number): Size | undefined {
  const own = ownSize(picture)
  const at = (px: number) => Math.max(1, Math.round(px / density))
  return own && { width: at(own.width), height: at(own.height) }
}

const between = (least: number, value: number, most: number) => Math.min(most, Math.max(least, value))

/** How high the pictures of a message are together, with so much room for each line of them. */
export function sentHeight(sizes: (Size | undefined)[], room: number): number {
  const most = sizes.length > 1 ? SEVERAL : ALONE
  const scaleOf = ({ width, height }: Size) => Math.min(1, most.width / width, room / width, most.height / height)
  const [first] = sizes
  if (sizes.length === 1) return first ? Math.max(most.least, first.height * scaleOf(first)) : most.least
  const widths = sizes.map((size) => (size ? Math.max(most.least, size.width * scaleOf(size)) : UNKNOWN.sent.width))
  return linesHigh(widths, SEVERAL.height, SENT_GAP, room)
}

/** How high tiles of one height are that go on in the next line where there is no more room. */
function linesHigh(widths: number[], height: number, gap: number, room: number): number {
  let lines = 1
  let taken = 0
  for (const width of widths) {
    const next = taken === 0 ? width : taken + gap + width
    if (next > room && taken > 0) lines++
    taken = next > room ? width : next
  }
  return lines * height + (lines - 1) * gap
}

/** One or two of the agent's: how wide each is for its height, and that height, as CSS and for so much room. */
export function rowOf(sizes: (Size | undefined)[]) {
  const ratios = sizes.map((size) => {
    const { width, height } = size ?? UNKNOWN.made
    return between(1 / 3, width / height, 3)
  })
  const most = between(120, Math.max(...sizes.map((size) => size?.height ?? MOST_HEIGHT)), MOST_HEIGHT)
  const all = ratios.reduce((sum, ratio) => sum + ratio, 0)
  const widest = Math.max(...ratios)
  const taken = (ratios.length - 1) * GAP + 1
  const two = ratios.length === 2
  return {
    ratios,
    height: `clamp(${LEAST_HEIGHT}px, min((100cqw - ${taken}px) / ${all}${two ? `, (100cqw - ${taken + LEAST_WIDTH}px) / ${widest}` : ""}), ${most}px)`,
    heightIn: (room: number) => {
      const free = room - taken
      return between(LEAST_HEIGHT, Math.min(free / all, two ? (free - LEAST_WIDTH) / widest : Infinity), most)
    },
  }
}

/** Three or more of them: four are two and two. */
export const columnsOf = (count: number) => (count === 4 ? 2 : 3)

export function madeHeight(sizes: (Size | undefined)[], room: number): number {
  if (sizes.length < 3) {
    const { ratios, heightIn } = rowOf(sizes)
    const height = heightIn(room)
    const widths = ratios.map((ratio) => between(LEAST_WIDTH, ratio * height, room))
    return linesHigh(widths, height, GAP, room)
  }
  const columns = columnsOf(sizes.length)
  const rows = Math.ceil(sizes.length / columns)
  const gaps = (columns - 1) * GAP
  const tile = (Math.min(room, columns * TILE + gaps) - gaps) / columns
  return (rows * tile * 3) / 4 + (rows - 1) * GAP
}

/**
 * What a picture in the talk is drawn from: as sharp as any screen, also in a tile that only its beginning fills. No
 * higher than a computer with an older Veynode takes.
 */
export function copySize({ width = 0, height = 0 }: Partial<Size>): Size {
  const wide = Math.min(width, 3 * TILE)
  return { width: 1440, height: between(3 * MOST_HEIGHT, Math.ceil((height * wide) / (width || 1)), 4000) }
}
