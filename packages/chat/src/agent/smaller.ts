type Size = { width: number; height: number }

/**
 * So many px on its longer side. The models see no more of a picture, and Claude refuses a whole chat with more than 20
 * pictures when one of them has over 3000.
 */
const MOST_PX = 2576
/** Nobody who runs the models takes less in one: 5 MB in base64. A larger one goes as a file, as what is no picture. */
export const PICTURE_BYTES = 3.75 * 1000 * 1000
/** Not a GIF: it would stop moving. */
const TYPES = ["image/png", "image/jpeg", "image/webp"]
/** How much it is that goes is only known once it was read. */
export const getsSmaller = ({ type }: Blob): boolean => TYPES.includes(type)

/** The largest that a picture may be, in its own shape. */
export function within({ width, height }: Size, most = MOST_PX): Size {
  const by = Math.min(1, most / Math.max(width, height))
  return { width: Math.max(1, Math.round(width * by)), height: Math.max(1, Math.round(height * by)) }
}

/** So many times as tall as wide is a screenshot of a whole page. */
const LONG = 3
/** Taller ones are made smaller after all: each part is a picture of its own to the models. */
const MOST_PARTS = 8
/** A line of words that is cut through is whole in the next part. */
const OVERLAP = 64

/** Which parts a picture goes in. A long screenshot would be so narrow in one that nobody could read it. */
export function partsOf({ width, height }: Size): { top: number; height: number }[] {
  const most = Math.max(width, MOST_PX)
  if (height <= most || height < width * LONG) return [{ top: 0, height }]
  const count = Math.min(MOST_PARTS, Math.ceil((height - OVERLAP) / (most - OVERLAP)))
  const each = Math.ceil((height + (count - 1) * OVERLAP) / count)
  return Array.from({ length: count }, (_, i) => {
    const top = i * (each - OVERLAP)
    return { top, height: Math.min(each, height - top) }
  })
}

/** A photo as large as the models look at it, a long one in parts. */
export async function smaller(file: File): Promise<Blob[]> {
  if (!getsSmaller(file)) return [file]
  // It turns a photo that lies on its side in the file.
  const picture = await createImageBitmap(file).catch(() => undefined)
  // Nor can the models, and one they refuse is refused again with every later turn. It goes as a file.
  if (!picture) return [new Blob([file], { type: "application/octet-stream" })]
  try {
    const parts = partsOf(picture)
    const { width, height } = within(picture)
    const fits = width === picture.width && height === picture.height
    if (fits && file.size <= PICTURE_BYTES) return [file]
    const drawn: Blob[] = []
    for (const part of parts) drawn.push(await draw(picture, part, file.type))
    return drawn
  } catch {
    return [file]
  } finally {
    // It is some 200 MB of a large photo, which a phone has not twice.
    picture.close()
  }
}

async function draw(picture: ImageBitmap, part: { top: number; height: number }, type: string): Promise<Blob> {
  const { width, height } = within({ width: picture.width, height: part.height })
  const canvas = new OffscreenCanvas(width, height)
  const context = canvas.getContext("2d")!
  context.imageSmoothingQuality = "high"
  context.drawImage(picture, 0, part.top, picture.width, part.height, 0, 0, width, height)
  if (type !== "image/jpeg") {
    // The words in a screenshot stay sharp.
    const sharp = await canvas.convertToBlob({ type: "image/png" })
    if (sharp.size <= PICTURE_BYTES) return sharp
    // What one can see through would be black in a JPEG.
    context.globalCompositeOperation = "destination-over"
    context.fillStyle = "white"
    context.fillRect(0, 0, width, height)
  }
  return await canvas.convertToBlob({ type: "image/jpeg", quality: 0.9 })
}
