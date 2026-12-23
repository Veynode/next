import { useId, useMemo } from "react"

import { faceColor, faceTilt, stickerRing, type FaceLook, uniqueIds } from "./look"
import { screenFace, type Mood } from "./screen-face"

export type BotFaceProps = {
  look: FaceLook
  /** What the face says: idle, thinking, working, waiting, done, failed, inactive… */
  mood?: Mood | undefined
  size?: number | undefined
}

/**
 * A Bot's face. One component for every place a face appears. It peeks up from the bottom of its circle. From 24px
 * up it is a round sticker (white ring, shadow, tilt); smaller ones are drawn flat, as stickers are.
 */
export function BotFace({ look, mood = "idle", size = 40 }: BotFaceProps) {
  const suffix = useId().replace(/[^\w-]/g, "")
  const svg = useMemo(
    () =>
      uniqueIds(
        screenFace({
          head: look.head,
          accessory: look.accessory,
          color: faceColor(look.tone),
          mood,
          animated: size >= 18,
          peek: true,
          seed: look.seed,
        }),
        suffix,
      ),
    [suffix, look.head, look.accessory, look.tone, look.seed, mood, size],
  )
  const sticker = size >= 24 && {
    boxShadow: stickerRing(size),
    transform: `rotate(${faceTilt(look.seed)}deg) scale(.9)`,
  }
  return (
    <span
      aria-hidden
      data-sticker="face"
      className="block shrink-0 overflow-hidden rounded-full [&>svg]:size-full"
      style={{ width: size, height: size, ...sticker }}
      dangerouslySetInnerHTML={{ __html: svg }}
    />
  )
}
