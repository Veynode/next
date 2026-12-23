import { type NamedPicture, pictureSize, type Size } from "@veynode/protocol"

import type { Picture } from "./timeline"

const MOST: Size = { width: 320, height: 256 }
/** A strip, such as a toolbar, may be wider until it is this high: nothing can be read in it otherwise. */
const STRIP: Size = { width: 640, height: 48 }

/** How large it is, as far as that is known. */
export function ownSize({ data, named }: Picture): Size | undefined {
  if (!named) return pictureSize(data)
  const { width, height } = named
  return width && height ? { width, height } : undefined
}

/** How large it is drawn: whole, and no larger than it is. */
export function drawnSize(picture: Picture): Size {
  const own = ownSize(picture)
  if (!own) return MOST
  const within = (most: Size) => Math.min(1, most.width / own.width, most.height / own.height)
  const scale = Math.max(within(MOST), within(STRIP))
  return { width: Math.max(1, Math.round(own.width * scale)), height: Math.max(1, Math.round(own.height * scale)) }
}

/** So many pixels a phone has for each px. */
const SHARPEST = 3

/** What it is drawn from: as sharp as any screen, and the viewer starts with it. */
export function copySize(named: NamedPicture): Size {
  const { width, height } = drawnSize({ data: "", mimeType: "", named })
  return { width: width * SHARPEST, height: height * SHARPEST }
}
