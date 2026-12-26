import type { Size } from "@veynode/protocol"

/** In px: one that lies is up to 480 by 320, and one that stands 320 by 480. The styles have the same numbers. */
const LONG = 480
const SHORT = 320

/** One that is higher or wider than this has black beside it. */
export const ratioOf = ({ width, height }: Size): number => Math.min(3, Math.max(9 / 16, width / height))

/** How high the picture of a video is, with so much room. */
export function videoHeight(video: Size, room: number): number {
  const ratio = ratioOf(video)
  return Math.min(room, LONG, SHORT * Math.max(1, ratio), LONG * ratio) / ratio
}
