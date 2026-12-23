import { useId } from "react"
import { cn } from "cn"

import {
  defaultColor,
  drawings,
  paints,
  ROW_STICKER,
  STICKER_MIN_SIZE,
  type Drawing,
  type StickerColor,
  type StickerKind,
} from "./art"

export type StickerProps = {
  kind: StickerKind
  color?: StickerColor | undefined
  /** `row`: as every row of a list has it. */
  size?: number | "row" | undefined
  /** Draw without the outline, shadow and tilt. By itself below STICKER_MIN_SIZE. */
  flat?: boolean | undefined
  className?: string | undefined
}

/** An object icon as a sticker: the kind's drawing, a white outline, a soft shadow, a tilt. */
export function Sticker({ kind, color = defaultColor[kind], ...look }: StickerProps) {
  const { tilt, sil, art } = drawings[kind] as Drawing
  return <StickerSvg tilt={tilt} sil={sil} art={art(paints[color])} {...look} />
}

type StickerSvgProps = Pick<StickerProps, "size" | "flat" | "className"> & { tilt: number; sil: string; art: string }

/** `art`: the drawing itself, as SVG. `sil`: its outline, along which the sticker is cut. */
export function StickerSvg({ tilt, sil, art, size: wanted = 32, flat, className }: StickerSvgProps) {
  const size = wanted === "row" ? ROW_STICKER : wanted
  const isFlat = flat ?? size < STICKER_MIN_SIZE
  const id = useId().replace(/:/g, "")
  const svg = isFlat
    ? `<g transform="translate(32 32) scale(1.14) translate(-32 -32)">${art}</g>`
    : `<defs><clipPath id="${id}c"><path d="${sil}"/></clipPath>` +
      `<filter id="${id}f" x="-20%" y="-20%" width="140%" height="150%"><feDropShadow dx="0" dy="1.6" stdDeviation="1.4" flood-color="#0b0d12" flood-opacity=".26"/></filter></defs>` +
      `<g transform="rotate(${tilt} 32 32) translate(4.5 4.5) scale(.86)">` +
      `<path d="${sil}" fill="#fff" stroke="#fff" stroke-width="7.5" stroke-linejoin="round" filter="url(#${id}f)"/>` +
      `<g clip-path="url(#${id}c)">${art}<path d="M-6 34L42 -4h9L-6 44Z" fill="#fff" opacity=".16"/></g></g>`
  return (
    <svg
      aria-hidden
      data-sticker=""
      focusable="false"
      viewBox="0 0 64 64"
      overflow="visible"
      width={size}
      height={size}
      // Rows size every nested svg (size-4, size-full); the sticker keeps the size it was given.
      className={cn("shrink-0", className)}
      style={{ width: size, height: size }}
      dangerouslySetInnerHTML={{ __html: svg }}
    />
  )
}
