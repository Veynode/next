import { useId, useMemo } from "react"

import { faceColor, type FaceLook, uniqueIds } from "./look"
import { screenFace } from "./screen-face"

/** A plain face for choosing between looks: the whole head shown (no peeking), no sticker. */
export function FaceThumb({ look, size = 30 }: { look: FaceLook; size?: number | undefined }) {
  const suffix = useId().replace(/[^\w-]/g, "")
  const svg = useMemo(
    () =>
      uniqueIds(
        screenFace({
          head: look.head,
          accessory: look.accessory,
          color: faceColor(look.tone),
          mood: "idle",
          animated: false,
          peek: false,
          lean: true,
          seed: look.seed,
        }),
        suffix,
      ),
    [suffix, look.head, look.accessory, look.tone, look.seed],
  )
  return (
    <span
      aria-hidden
      className="block shrink-0 [&>svg]:size-full"
      style={{ width: size, height: size }}
      dangerouslySetInnerHTML={{ __html: svg }}
    />
  )
}
