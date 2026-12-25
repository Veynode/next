import { type StickerKind, ToastSticker } from "@veynode/ui"
import type { ReactNode } from "react"

/**
 * A card in the talk that says how work stands, as a toast is one: the sticker of the thing it is about, with a red mark
 * if it went wrong, what it is, and a quiet line. What more there is goes between that and its foot.
 */
export function TalkCard({
  sticker,
  failed,
  title,
  detail,
  children,
}: {
  sticker: StickerKind | undefined
  failed: boolean
  title: ReactNode
  detail?: ReactNode
  children?: ReactNode
}) {
  return (
    <div data-slot="talk-card" data-brief={detail ? undefined : ""}>
      <div data-slot="talk-card-head">
        <ToastSticker sticker={sticker} failed={failed} />
        <div className="min-w-0">
          <p data-slot="talk-card-title">{title}</p>
          {detail && <p data-slot="talk-card-detail">{detail}</p>}
        </div>
      </div>
      {children}
    </div>
  )
}

/** The ways on, each as wide as the others: `Button`s with `data-wide`. */
export const TalkCardFoot = ({ children }: { children: ReactNode }) => (
  <div data-slot="talk-card-foot" data-fold-row="">
    {children}
  </div>
)
