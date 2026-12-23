import { avatarColors, lookColors, type AvatarColorName, type FaceAccessory, type FaceHead } from "./avatar"

/** How a Bot looks: everything a face needs, and nothing about the Bot itself. */
export type FaceLook = {
  /** Stable per Bot (its id): picks the face's tilt and the small variations of its drawing. */
  seed: string
  tone: AvatarColorName
  head: FaceHead
  accessory: FaceAccessory
}

export const faceColor = (tone: AvatarColorName) => avatarColors[lookColors.indexOf(tone)] ?? "#328cff"

const tilts = [-6, 5, -4, 6, -5]
/** A face's sticker tilt, the same for a Bot everywhere it appears. */
export const faceTilt = (seed: string) => tilts[[...seed].reduce((n, c) => n + c.charCodeAt(0), 0) % tilts.length] ?? -5

/** The white ring and soft shadow of a round sticker, scaled to its size. */
export const stickerRing = (size: number) =>
  `0 0 0 ${Math.max(2, size * 0.055).toFixed(1)}px #fff, 0 ${(size * 0.04).toFixed(1)}px ${(size * 0.1).toFixed(1)}px ${(size * 0.02).toFixed(1)}px rgb(11 13 18 / 0.26)`

/**
 * Gives an SVG's ids (and the url(#…) / href="#…" that point at them) a per-instance suffix.
 * The same Bot's face is often drawn twice on a page (a list row and a header, or a page kept
 * mounted under the one on top); with shared ids the visible copy would paint the hidden
 * copy's gradients and clips, which do not render.
 */
export function uniqueIds(svg: string, suffix: string): string {
  const ids = new Set([...svg.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1] as string))
  let out = svg
  for (const id of ids) {
    const esc = id.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
    out = out
      .replace(new RegExp(`id="${esc}"`, "g"), `id="${id}${suffix}"`)
      .replace(new RegExp(`url\\(#${esc}\\)`, "g"), `url(#${id}${suffix})`)
      .replace(new RegExp(`href="#${esc}"`, "g"), `href="#${id}${suffix}"`)
  }
  return out
}
