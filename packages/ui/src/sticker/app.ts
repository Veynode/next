import { type Paint, paints, type StickerColor } from "./art"

const TILE = "M20 8h24a12 12 0 0 1 12 12v24a12 12 0 0 1-12 12H20a12 12 0 0 1-12-12V20a12 12 0 0 1 12-12Z"

/** Not the quiet ones, which are for places in the app. */
const COLORS: StickerColor[] = ["blue", "teal", "green", "yellow", "orange", "pink", "purple", "black"]

export function paintOf(name: string): Paint {
  let sum = 0
  for (const c of name.toLowerCase()) sum = (sum * 31 + c.codePointAt(0)!) >>> 0
  return paints[COLORS[sum % COLORS.length]!]
}

/** Only ever a letter or a digit: it goes into the drawing as it is. */
export const letterOf = (name: string): string => /[\p{L}\p{N}]/u.exec(name)?.[0].toUpperCase() ?? ""

/** Nothing else gets into the drawing. */
const LOGO = /^(data:image\/[\w.+-]+;base64,[\w+/=]+|(\/[\w.-]+)+)$/

export function drawApp([body, shade, light, ink]: Paint, letter: string, logo?: string) {
  const art =
    logo && LOGO.test(logo)
      ? // Under one that is cut out it is paper.
        `<path d="${TILE}" fill="#fff"/><image href="${logo}" x="8" y="8" width="48" height="48"/>`
      : `<path d="${TILE}" fill="${body}"/><path d="M8 8h48v11H8Z" fill="${shade}"/>` +
        `<circle cx="17" cy="14" r="1.9" fill="${light}"/><circle cx="23.5" cy="14" r="1.9" fill="${light}"/>` +
        `<text x="32" y="48" text-anchor="middle" font-family="ui-rounded, system-ui, sans-serif" font-weight="800" font-size="31" fill="${ink}">${letter}</text>`
  return { tilt: 5, sil: TILE, art }
}
