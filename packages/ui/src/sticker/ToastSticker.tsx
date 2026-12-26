import type { CSSProperties } from "react"

import { alertDrawing, type StickerKind } from "./art"
import { Sticker, StickerSvg } from "./Sticker"

const SIZE = 40

/**
 * What a toast is about, or a card that says the same in its place, with a red mark if it went wrong. `Toaster` takes
 * it as its `picture`. `size`: larger, where it stands in the place of a page.
 */
export function ToastSticker({
  sticker,
  failed,
  size = SIZE,
}: {
  sticker: StickerKind | undefined
  failed: boolean
  size?: number
}) {
  if (!sticker && !failed) return null
  return (
    <span data-slot="toast-picture" style={{ "--picture": `${size}px` } as CSSProperties}>
      {sticker ? <Sticker kind={sticker} size={size} /> : <StickerSvg {...alertDrawing} size={size} />}
      {sticker && failed && <span data-slot="toast-badge">!</span>}
    </span>
  )
}
