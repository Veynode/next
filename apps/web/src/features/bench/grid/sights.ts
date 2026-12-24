import { useSyncExternalStore } from "react"

import { paint } from "./paint"

/** A card is as high as this, by its width. */
export const RATIO = 1.36
/** As wide as a card is on a phone, at two px for each. */
const WIDTH = 360
/** So many are kept, about 20 KB each. */
const MOST = 24
/** Left from the grid, a tab looks as it did when that opened: no other picture is made while the card flies. */
const FRESH_MS = 10_000

/** `picture`: a JPEG, as a data URL. */
type Sight = { picture: string; isDark: boolean; at: number }

/** How each tab looked when it was last left on this device, the latest last. Nothing else is kept of a tab out of sight. */
const sights = new Map<string, Sight>()
const listeners = new Set<() => void>()

export function keepSight(key: string, sight: Sight): void {
  sights.delete(key)
  sights.set(key, sight)
  for (const old of sights.keys()) {
    if (sights.size <= MOST) break
    sights.delete(old)
  }
  for (const listener of listeners) listener()
}

export const sightOf = (key: string): Sight | undefined => sights.get(key)

const isDark = () => document.documentElement.classList.contains("dark")

/** One canvas for all of them, which has no memory between two. */
let canvas: HTMLCanvasElement | undefined

/**
 * Makes a picture of what the person sees of a tab, at once: the tab may be gone right after, and the grid waits for it.
 * `toBlob` would let a slow phone wait for a second, until the browser has nothing else to do.
 */
function draw(key: string, panel: HTMLElement): void {
  const { left, top, width, height } = panel.getBoundingClientRect()
  if (width === 0 || height === 0) return
  canvas ??= document.createElement("canvas")
  Object.assign(canvas, { width: WIDTH, height: Math.round(WIDTH * RATIO) })
  // Read right after: not one of the graphics chip, which it would have to come back from.
  const pen = canvas.getContext("2d", { alpha: false, willReadFrequently: true })
  if (!pen) return
  const scale = WIDTH / width
  pen.fillStyle = getComputedStyle(panel.closest(".bg-background") ?? document.body).backgroundColor
  pen.fillRect(0, 0, canvas.width, canvas.height)
  pen.setTransform(scale, 0, 0, scale, -left * scale, -top * scale)
  const drawn = paint(panel, pen, { left, top, right: left + width, bottom: top + Math.min(height, width * RATIO) })
  // What has not loaded yet is no picture, and a part of one is not better than the last.
  if (drawn === "whole" || (drawn === "part" && sightOf(key)?.isDark !== isDark()))
    keepSight(key, { picture: canvas.toDataURL("image/jpeg", 0.72), isDark: isDark(), at: performance.now() })
  // Safari keeps what a canvas had until it is collected.
  canvas.width = canvas.height = 0
}

function look(key: string, panel: HTMLElement): void {
  try {
    draw(key, panel)
  } catch {
    // The tab goes on without it.
  }
}

/** The tab that is on the screen, and the element it is in. */
let shown: { key: string; panel: HTMLElement } | undefined

/** From now on this tab is seen, until what is given back is called: then its picture is kept. */
export function showsTab(key: string, panel: HTMLElement): () => void {
  const own = { key, panel }
  shown = own
  return () => {
    if (shown === own) shown = undefined
    const last = sightOf(key)
    if (last && last.at === openedAt && last.at > performance.now() - FRESH_MS) return
    look(key, panel)
  }
}

/** When the picture was made that the grid opened with. */
let openedAt: number | undefined

/** A picture of the tab in front, before the grid covers it. */
export function lookNow(): void {
  if (!shown) return
  const { key, panel } = shown
  look(key, panel)
  openedAt = sightOf(key)?.at
}

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => listeners.delete(listener)
}
/** The last picture of a tab, if there is one in the colours the app has now. */
export const useSight = (key: string): string | undefined =>
  useSyncExternalStore(
    subscribe,
    () => {
      const sight = sightOf(key)
      return sight?.isDark === isDark() ? sight.picture : undefined
    },
    () => undefined,
  )
