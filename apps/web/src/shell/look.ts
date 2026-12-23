import type { ChosenIcon } from "@veynode/protocol"
import { defaultColor, paints, type StickerColor, type StickerKind } from "@veynode/ui"

/** What the node keeps are names. One that this version does not know is the usual icon. */
export function lookOf(icon: ChosenIcon | undefined, usual: StickerKind) {
  const kind = icon && Object.hasOwn(defaultColor, icon.kind) ? (icon.kind as StickerKind) : usual
  const color = icon?.color && Object.hasOwn(paints, icon.color) ? (icon.color as StickerColor) : undefined
  return { kind, color }
}
