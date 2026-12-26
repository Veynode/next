import { type RefObject, useCallback, useEffectEvent, useLayoutEffect, useRef } from "react"

import { fullScale, lookAt, type Place, type Size, type View, wholeScale } from "./view"

/**
 * For fingers, which cannot point at what is small: the picture is larger than its frame and follows the pointer. An
 * upright phone starts so, and one on its side with the whole screen, which fits it. With a mouse all of it is seen.
 * `picture`: how large it is in px of its own. `show` draws it so, or without a view as it is by itself.
 */
export function useView({
  frame,
  picture,
  pointer,
  active,
  show,
}: {
  frame: RefObject<HTMLElement | null>
  picture: RefObject<Size | null>
  pointer: RefObject<HTMLElement | null>
  active: boolean
  show: (frame: Size, view: View | undefined) => void
}) {
  const view = useRef<View>(undefined)
  const at = useRef<Place>({ x: 0.5, y: 0.5 })
  const showNow = useRef(show)
  useLayoutEffect(() => {
    showNow.current = show
  })

  /** `scaled`: the scale to draw it at, from the frame and the picture. */
  const draw = useCallback(
    (scaled: (frame: Size, picture: Size) => number) => {
      const [box, size] = [frame.current?.getBoundingClientRect(), picture.current]
      if (!box || !size) return
      const next = lookAt(box, size, at.current, scaled(box, size), view.current)
      view.current = next
      showNow.current(box, next)
      const [x, y] = [at.current.x * size.width, at.current.y * size.height]
      if (!pointer.current) return
      pointer.current.style.translate = `${next.left + x * next.scale}px ${next.top + y * next.scale}px`
      pointer.current.style.setProperty("--scale", `${next.scale}`)
    },
    [frame, picture, pointer],
  )
  const reset = useEffectEvent((box: Size) => show(box, undefined))

  useLayoutEffect(() => {
    const box = frame.current
    if (!active || !box || !matchMedia("(pointer: coarse)").matches) return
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
      reset({ width: box.clientWidth, height: box.clientHeight })
    }
  }, [active, frame, draw])

  return {
    /** How it is drawn now. */
    now: () => view.current,
    point: (place: Place) => {
      at.current = place
      if (view.current) draw(() => view.current!.scale)
    },
    /** All of it is seen again, as for another picture. */
    whole: () => {
      if (view.current) draw(wholeScale)
    },
    zoom: (by: number) => {
      if (view.current) draw(() => view.current!.scale * by)
    },
  }
}
