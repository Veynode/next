import { ARROW, type Shape } from "../../shell/pad/Pointer"
import type { Cursor } from "./wire"

export function shapeOf({ width, height, hotX, hotY, pixels }: Cursor): Shape {
  if (!pixels) return ARROW
  const image = new ImageData(new Uint8ClampedArray(pixels), width, height)
  if (image.data.every((value, i) => i % 4 !== 3 || value === 0)) return null
  const canvas = Object.assign(document.createElement("canvas"), { width, height })
  canvas.getContext("2d")?.putImageData(image, 0, 0)
  return { url: canvas.toDataURL(), width, height, hotX, hotY }
}

/** The same for a mouse, which the browser draws. A Retina screen draws it twice as large. */
export function cssOf(shape: Shape): string {
  if (!shape) return "none"
  if (shape === ARROW) return "default"
  const scale = shape.width > 32 ? 2 : 1
  return `image-set(url(${shape.url}) ${scale}x) ${Math.round(shape.hotX / scale)} ${Math.round(shape.hotY / scale)}, default`
}
