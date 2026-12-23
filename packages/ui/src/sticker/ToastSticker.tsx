import { alertDrawing, type StickerKind } from "./art"
import { Sticker, StickerSvg } from "./Sticker"

const SIZE = 40

/**
 * What a toast is about, or a card that says the same in its place, with a red mark if it went wrong. `Toaster` takes
 * it as its `picture`.
 */
export function ToastSticker({ sticker, failed }: { sticker: StickerKind | undefined; failed: boolean }) {
  if (!sticker && !failed) return null
  return (
    <span data-slot="toast-picture">
      {sticker ? <Sticker kind={sticker} size={SIZE} /> : <StickerSvg {...alertDrawing} size={SIZE} />}
      {sticker && failed && <span data-slot="toast-badge">!</span>}
    </span>
  )
}
