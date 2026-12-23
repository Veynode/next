import { type RefObject, useCallback, useLayoutEffect, useRef } from "react"

import { fullScale, lookAt, type View, wholeScale } from "./view"
import type { Place } from "./wire"

/** Draws the picture so. The canvas is as large as the frame, with the whole picture in the middle. */
export function show(picture: HTMLCanvasElement, box: DOMRect, view: View): void {
  const whole = wholeScale(box, picture)
  const by = view.scale / whole
  const [emptyX, emptyY] = [box.width - picture.width * whole, box.height - picture.height * whole]
  picture.style.transform = `translate(${view.left - (emptyX / 2) * by}px, ${view.top - (emptyY / 2) * by}px) scale(${by})`
}

/**
 * For fingers, which cannot point at what is small: the picture is larger than its frame and follows the pointer. An
 * upright phone starts so, and one on its side with the whole screen, which fits it. With a mouse all of it is seen.
 */
export function useView({
  frame,
  canvas,
  pointer,
  active,
}: {
  frame: RefObject<HTMLElement | null>
  canvas: RefObject<HTMLCanvasElement | null>
  pointer: RefObject<HTMLElement | null>
  active: boolean
}) {
  const view = useRef<View>(undefined)
  const at = useRef<Place>({ x: 0.5, y: 0.5 })

  /** `scaled`: the scale to draw it at, from the frame and the picture. */
  const draw = useCallback(
    (scaled: (frame: DOMRect, picture: HTMLCanvasElement) => number) => {
      const [box, picture] = [frame.current?.getBoundingClientRect(), canvas.current]
      if (!box || !picture) return
      const next = lookAt(box, picture, at.current, scaled(box, picture), view.current)
      view.current = next
      show(picture, box, next)
      const [x, y] = [at.current.x * picture.width, at.current.y * picture.height]
      if (!pointer.current) return
      pointer.current.style.translate = `${next.left + x * next.scale}px ${next.top + y * next.scale}px`
      pointer.current.style.setProperty("--scale", `${next.scale}`)
    },
    [frame, canvas, pointer],
  )

  useLayoutEffect(() => {
    const [box, picture] = [frame.current, canvas.current]
    if (!active || !box || !picture || !matchMedia("(pointer: coarse)").matches) return
    let width = 0
    const observer = new ResizeObserver(() => {
      // The keyboard takes from the height only, and the words stay as large as they were.
      if (box.clientWidth === width && view.current) return draw(() => view.current!.scale)
      width = box.clientWidth
      view.current = undefined
      draw(box.clientHeight > width ? fullScale : wholeScale)
    })
    observer.observe(box)
    return () => {
      observer.disconnect()
      view.current = undefined
      picture.style.transform = ""
    }
  }, [active, frame, canvas, draw])

  return {
    point: (place: Place) => {
      at.current = place
      if (view.current) draw(() => view.current!.scale)
    },
    zoom: (by: number) => {
      if (view.current) draw(() => view.current!.scale * by)
    },
  }
}
