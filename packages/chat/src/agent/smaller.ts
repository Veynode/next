type Size = { width: number; height: number }

/**
 * So many px on its longer side. The models see no more of a picture, and Claude refuses a whole chat with more than 20
 * pictures when one of them has over 3000.
 */
const MOST_PX = 2576
/** The models take no more in one picture. A larger one goes as a file, like everything that is not a picture. */
export const PICTURE_BYTES = 5 * 1000 * 1000
/** Not a GIF: it would stop moving. */
const TYPES = ["image/png", "image/jpeg", "image/webp"]

/** The largest that a picture may be, in its own shape. */
export function within({ width, height }: Size, most = MOST_PX): Size {
  const by = Math.min(1, most / Math.max(width, height))
  return { width: Math.max(1, Math.round(width * by)), height: Math.max(1, Math.round(height * by)) }
}

/** A photo as large as the models look at it. As it is when it is no larger, or the browser cannot read it. */
export async function smaller(file: File): Promise<Blob> {
  if (!TYPES.includes(file.type)) return file
  // It turns a photo that lies on its side in the file.
  const picture = await createImageBitmap(file).catch(() => undefined)
  if (!picture) return file
  try {
    const { width, height } = within(picture)
    if (width === picture.width && height === picture.height && file.size <= PICTURE_BYTES) return file
    const canvas = new OffscreenCanvas(width, height)
    const context = canvas.getContext("2d")!
    context.imageSmoothingQuality = "high"
    context.drawImage(picture, 0, 0, width, height)
    if (file.type !== "image/jpeg") {
      // The words in a screenshot stay sharp.
      const sharp = await canvas.convertToBlob({ type: "image/png" })
      if (sharp.size <= PICTURE_BYTES) return sharp
      // What one can see through would be black in a JPEG.
      context.globalCompositeOperation = "destination-over"
      context.fillStyle = "white"
      context.fillRect(0, 0, width, height)
    }
    return await canvas.convertToBlob({ type: "image/jpeg", quality: 0.9 })
  } catch {
    return file
  } finally {
    // It is some 200 MB of a large photo, which a phone has not twice.
    picture.close()
  }
}
