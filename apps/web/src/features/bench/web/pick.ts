import { type PageElement, pageElement } from "@veynode/protocol"

import { describe, originalOf } from "./in-page"
import type { LivePage } from "./page"

export type Box = { x: number; y: number; width: number; height: number }
/** An element of the page. `box`: where it is seen. `size`: how large it is, in the page's own px. */
export type Picked = { objectId: string; name: string; box: Box; size: { width: number; height: number } }

const GROUP = "picked"
/** Around the element in its picture. */
const AROUND = 24
const LARGEST = 1200

/** What its picture shows of a page of this width and height. */
export function aroundOf(box: Box, width: number, height: number): Box {
  const [x, y] = [Math.max(0, box.x - AROUND), Math.max(0, box.y - AROUND)]
  return {
    ...{ x, y },
    width: Math.min(width - x, box.width + 2 * AROUND),
    height: Math.min(height - y, box.height + 2 * AROUND),
  }
}

/** `this` is the element. As Chromium's own tools write it. */
const NAME = `function() {
  const classes = [...this.classList].slice(0, 2).map((name) => "." + name).join("")
  return this.localName + (this.id ? "#" + this.id : classes)
}`

export const beginPicking = (page: LivePage): void => page.tell("DOM.enable")
export function endPicking(page: LivePage): void {
  page.tell("Runtime.releaseObjectGroup", { objectGroup: GROUP })
  page.tell("DOM.disable")
}

/** What is seen of all of the page. One that knows no phones is shown there smaller than it is: `scale`. */
type Sight = Record<"offsetX" | "offsetY" | "pageX" | "pageY" | "clientWidth" | "scale", number>
export const sightOf = async (page: LivePage) =>
  (await page.ask<{ cssVisualViewport: Sight }>("Page.getLayoutMetrics")).cssVisualViewport

export async function measure(page: LivePage, objectId: string): Promise<Picked | undefined> {
  const [seen, { result }, { quads }] = await Promise.all([
    sightOf(page),
    page.ask<{ result: { value?: string } }>("Runtime.callFunctionOn", {
      ...{ objectId, functionDeclaration: NAME, returnByValue: true },
    }),
    page.ask<{ quads: number[][] }>("DOM.getContentQuads", { objectId }),
  ])
  const points = quads.flat()
  if (points.length === 0) return undefined
  const [xs, ys] = [points.filter((_, i) => i % 2 === 0), points.filter((_, i) => i % 2 === 1)]
  const [x, y] = [Math.min(...xs), Math.min(...ys)]
  const size = { width: Math.max(...xs) - x, height: Math.max(...ys) - y }
  const box = {
    ...{ x: (x - seen.offsetX) * seen.scale, y: (y - seen.offsetY) * seen.scale },
    ...{ width: size.width * seen.scale, height: size.height * seen.scale },
  }
  return { objectId, name: result.value ?? "", box, size }
}

/** `x`, `y`: where it is seen. Chromium asks where that is in all of the page. */
export async function pickAt(page: LivePage, x: number, y: number): Promise<Picked | undefined> {
  const { pageX, pageY, scale } = await sightOf(page)
  const { backendNodeId } = await page.ask<{ backendNodeId: number }>("DOM.getNodeForLocation", {
    ...{ x: Math.round(pageX + x / scale), y: Math.round(pageY + y / scale), ignorePointerEventsNone: false },
  })
  const { object } = await page.ask<{ object: { objectId?: string } }>("DOM.resolveNode", {
    ...{ backendNodeId, objectGroup: GROUP },
  })
  return object.objectId === undefined ? undefined : await measure(page, object.objectId)
}

/** At the edge and not in the middle, where what is asked about it would cover it. */
export const showElement = (page: LivePage, objectId: string): void =>
  page.tell("Runtime.callFunctionOn", {
    ...{
      objectId,
      functionDeclaration: 'function() { this.scrollIntoView({ block: "nearest", behavior: "instant" }) }',
    },
  })

/** What the element is in, or the first that is in it. Undefined: there is none. */
export async function pickBeside(page: LivePage, objectId: string, where: "around" | "inside") {
  const around = "this.parentElement ?? this.getRootNode().host ?? null"
  const { result } = await page.ask<{ result: { objectId?: string } }>("Runtime.callFunctionOn", {
    objectId,
    functionDeclaration: `function() { return ${where === "around" ? around : "this.firstElementChild"} }`,
    objectGroup: GROUP,
  })
  return result.objectId === undefined ? undefined : await measure(page, result.objectId)
}

export async function describeElement(page: LivePage, objectId: string): Promise<PageElement> {
  const { result } = await page.ask<{ result: { value?: unknown } }>("Runtime.callFunctionOn", {
    objectId,
    functionDeclaration: `function() { return (${describe.toString()})(this, ${originalOf.toString()}) }`,
    ...{ returnByValue: true, awaitPromise: true },
  })
  return pageElement(result.value)
}

/** What is seen of the page, as a JPEG with this name: all of it, or around this place. */
export async function pictureOfPage(page: LivePage, name: string, around?: Box): Promise<File> {
  const type = "image/jpeg"
  const { data } = await page.ask<{ data: string }>("Page.captureScreenshot", { format: "jpeg", quality: 85 })
  const all = new Blob([Uint8Array.fromBase64(data)], { type })
  if (!around) return new File([all], `${name}.jpg`, { type })
  const [picture, seen] = await Promise.all([createImageBitmap(all), sightOf(page)])
  const by = picture.width / (seen.clientWidth * seen.scale)
  const part = aroundOf(around, picture.width / by, picture.height / by)
  const [left, top, width, height] = [part.x * by, part.y * by, part.width * by, part.height * by]
  const smaller = Math.min(1, LARGEST / Math.max(width, height))
  const canvas = document.createElement("canvas")
  Object.assign(canvas, {
    width: Math.max(1, Math.round(width * smaller)),
    height: Math.max(1, Math.round(height * smaller)),
  })
  canvas.getContext("2d")!.drawImage(picture, left, top, width, height, 0, 0, canvas.width, canvas.height)
  picture.close()
  const made = await new Promise<Blob>((resolve) => canvas.toBlob((blob) => resolve(blob ?? all), type, 0.85))
  return new File([made], `${name}.jpg`, { type })
}
