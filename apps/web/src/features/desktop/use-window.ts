import type { ScreenWindow } from "@veynode/protocol"
import { type RefObject, useEffectEvent, useLayoutEffect, useRef } from "react"

import { show } from "./use-view"
import { lookInto, type View, wholeScale } from "./view"
import type { Place } from "./wire"

const MOST_ZOOM = 4
/** A phone that is turned, or whose keyboard goes, takes some steps to its new size. */
const CALM_MS = 300
/** What was pressed stays over the keyboard: not lower than this in the frame. */
const LOWEST = 0.6

const between = (value: number, least: number, most: number) => Math.max(least, Math.min(most, value))

/**
 * One window of the computer by itself, in the shape of the frame. `wanted`: ask for that. `shown`: where it is on the
 * screen, once it is there. The keyboard covers a part of it and does not make it smaller.
 */
export function useWindow({
  frame,
  canvas,
  wanted,
  shown,
  fit,
}: {
  frame: RefObject<HTMLElement | null>
  canvas: RefObject<HTMLCanvasElement | null>
  wanted: boolean
  shown: ScreenWindow | undefined
  fit: (size: { width: number; height: number }) => void
}) {
  /** The frame without the keyboard. */
  const room = useRef({ width: 0, height: 0 })
  const view = useRef<View>(undefined)
  const zoomed = useRef(1)
  /** Another window is seen as a whole first. */
  const number = useRef<number>(undefined)
  /** The place that was touched last, and where that is in the frame, in px. */
  const at = useRef<Place>({ x: 0.5, y: 0.5 })
  const from = useRef<Place>({ x: 0, y: 0 })

  const draw = () => {
    const [box, picture] = [frame.current?.getBoundingClientRect(), canvas.current]
    if (!box || !picture || !shown || room.current.width === 0) return
    const { at: part, menu } = shown
    const next = lookInto(box, room.current, picture, part, zoomed.current, at.current, from.current, menu)
    view.current = next
    show(picture, box, next)
    // It slides back when the menu goes.
    if (!menu) keep()
    // The windows around it are not for this page.
    const whole = wholeScale(box, picture)
    const [width, height] = [picture.width * whole, picture.height * whole]
    const [left, top] = [(box.width - width) / 2, (box.height - height) / 2]
    const ends = [part, menu ?? part]
    const [x, y] = [Math.min(...ends.map((one) => one.x)), Math.min(...ends.map((one) => one.y))]
    const right = box.width - left - Math.max(...ends.map((one) => one.x + one.width)) * width
    const bottom = box.height - top - Math.max(...ends.map((one) => one.y + one.height)) * height
    picture.style.clipPath = `inset(${top + y * height}px ${right}px ${bottom}px ${left + x * width}px)`
  }
  /** It went only as far as the window goes. */
  const keep = () => {
    const [picture, now] = [canvas.current, view.current]
    if (!picture || !now) return
    from.current = {
      x: now.left + at.current.x * picture.width * now.scale,
      y: now.top + at.current.y * picture.height * now.scale,
    }
  }

  const drawAgain = useEffectEvent(draw)
  const ask = useEffectEvent(() => fit({ ...room.current }))

  useLayoutEffect(() => {
    const box = frame.current
    if (!wanted || !box) return
    let timer: ReturnType<typeof setTimeout> | undefined
    const observer = new ResizeObserver(() => {
      const [width, height] = [box.clientWidth, box.clientHeight]
      const last = room.current
      if (width !== last.width || height > last.height) {
        if (width !== last.width) zoomed.current = 1
        room.current = { width, height }
        clearTimeout(timer)
        timer = setTimeout(ask, CALM_MS)
      }
      from.current = { x: from.current.x, y: Math.min(from.current.y, height * LOWEST) }
      drawAgain()
    })
    observer.observe(box)
    return () => {
      clearTimeout(timer)
      observer.disconnect()
      room.current = { width: 0, height: 0 }
      zoomed.current = 1
    }
  }, [wanted, frame])

  useLayoutEffect(() => {
    const picture = canvas.current
    if (!shown || !picture) return
    if (shown.window !== number.current) zoomed.current = 1
    number.current = shown.window
    drawAgain()
    return () => {
      view.current = undefined
      picture.style.transform = ""
      picture.style.clipPath = ""
    }
  }, [shown, canvas])

  return {
    point: (place: Place) => {
      at.current = place
      keep()
    },
    pan: (x: number, y: number) => {
      from.current = { x: from.current.x + x, y: from.current.y + y }
      draw()
    },
    zoom: (by: number) => {
      zoomed.current = between(zoomed.current * by, 1, MOST_ZOOM)
      draw()
    },
  }
}
