import { drawApp, letterOf, paintOf } from "./app"
import { StickerSvg, type StickerProps } from "./Sticker"

export type AppStickerProps = Pick<StickerProps, "size" | "flat" | "className"> & {
  name: string
  /** Its own, as a data URL, or a file beside the page: "/store/ios.svg". */
  logo?: string | undefined
}

/** An App as a sticker: its logo, or a window with the first letter of its name, always in the same colour. */
export function AppSticker({ name, logo, ...look }: AppStickerProps) {
  return <StickerSvg {...drawApp(paintOf(name), letterOf(name), logo)} {...look} />
}
