import { useSyncExternalStore } from "react"

import { paint } from "./paint"

/** A card is as high as this, by its width. */
export const RATIO = 1.36
/** As wide as a card is on a phone, at two px for each. */
const WIDTH = 360
/** Of the one that takes the place of the page: a phone has three, but it moves at once. */
const LARGE = 2
/** So many are kept, about 30 KB each. */
const MOST = 24
/** Left from the grid, a tab looks as it did when that opened: no other picture is made while the card flies. */
const FRESH_MS = 10_000

/** `picture`: a JPEG of all of the tab, as a data URL. A card shows its upper part. */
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
 * `toBlob` would let a slow phone wait for a second, until the browser has nothing else to do. With `large` it also
 * answers with one as sharp as the page nearly is, which takes the page's place as the grid opens.
 */
function draw(key: string, panel: HTMLElement, large: boolean): HTMLCanvasElement | undefined {
  const { left, top, width, height } = panel.getBoundingClientRect()
  if (width === 0 || height === 0) return undefined
  const ground = getComputedStyle(panel.closest(".bg-background") ?? document.body).backgroundColor
  /** Never lower than a card. */
  const seen = Math.max(height, width * RATIO)
  const begin = (on: HTMLCanvasElement, scale: number) => {
    Object.assign(on, { width: Math.round(width * scale), height: Math.round(seen * scale) })
    // Read right after: not one of the graphics chip, which it would have to come back from.
    const pen = on.getContext("2d", { alpha: false, willReadFrequently: true })
    if (!pen) return undefined
    pen.fillStyle = ground
    pen.fillRect(0, 0, on.width, on.height)
    pen.setTransform(scale, 0, 0, scale, -left * scale, -top * scale)
    return pen
  }
  const own = large ? document.createElement("canvas") : (canvas ??= document.createElement("canvas"))
  const pen = begin(own, large ? LARGE : WIDTH / width)
  if (!pen) return undefined
  const drawn = paint(panel, pen, { left, top, right: left + width, bottom: top + height })
  const small = (canvas ??= document.createElement("canvas"))
  if (large) begin(small, WIDTH / width)?.drawImage(own, left, top, width, seen)
  // What has not loaded yet is no picture, and a part of one is not better than the last.
  if (drawn === "whole" || (drawn === "part" && sightOf(key)?.isDark !== isDark()))
    keepSight(key, { picture: small.toDataURL("image/jpeg", 0.72), isDark: isDark(), at: performance.now() })
  // Safari keeps what a canvas had until it is collected.
  small.width = small.height = 0
  return large && drawn === "whole" ? own : undefined
}

function look(key: string, panel: HTMLElement, large = false): HTMLCanvasElement | undefined {
  try {
    return draw(key, panel, large)
  } catch {
    // The tab goes on without it.
    return undefined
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
  const picture = look(key, panel, true)
  openedAt = sightOf(key)?.at
  front = picture && { key, picture }
}

/** The tab in front as it was when the grid opened, sharp. It takes some MB, so it goes with the grid. */
let front: { key: string; picture: HTMLCanvasElement } | undefined

/** How a tab looks on its page, as well as anybody knows. */
export function pageOf(key: string): HTMLCanvasElement | string | undefined {
  if (front?.key === key) return front.picture
  const sight = sightOf(key)
  return sight?.isDark === isDark() ? sight.picture : undefined
}
export function letGoOfPage(): void {
  if (front) front.picture.width = front.picture.height = 0
  front = undefined
}

/** Where the tab in front is on the page. */
export const pageBox = (): DOMRect | undefined => shown?.panel.getBoundingClientRect()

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
