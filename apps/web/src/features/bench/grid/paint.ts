import { lastOn } from "../../../shell/painter"

/** It is only ever a small picture: what is not drawn by then is left out, and nobody waits for it. */
const MOST_MS = 50
/** Of so many children only those in sight are looked at: a terminal has thousands of lines. */
const MANY = 48

type Pen = CanvasRenderingContext2D
type Sight = { left: number; top: number; right: number; bottom: number }

const isClear = (color: string) => color === "transparent" || /[,/] ?0\)$/.test(color)
const isIn = (box: DOMRect, sight: Sight) =>
  box.bottom > sight.top && box.top < sight.bottom && box.right > sight.left && box.left < sight.right

/** The children from the first in sight to the last: in a long list they stand one under the other. */
function inSight(element: Element, sight: Sight): Iterable<Node> {
  const { children, childNodes } = element
  if (children.length < MANY || children.length !== childNodes.length) return childNodes
  let [from, to] = [0, children.length]
  while (from < to) {
    const middle = (from + to) >> 1
    if (children[middle]!.getBoundingClientRect().bottom <= sight.top) from = middle + 1
    else to = middle
  }
  let end = from
  while (end < children.length && children[end]!.getBoundingClientRect().top < sight.bottom) end++
  return [...children].slice(from, end)
}

/**
 * Draws what is seen of an element, as it is on the screen now: grounds, words, pictures, icons and the screens on a
 * canvas. A browser does not give a picture of its page, and a copy of the elements would stay in memory. It is seen at
 * less than half its size, so what is fine is left out. Of `none` there were only empty grounds,
 * and for all of a `part` there was no time.
 */
export function paint(root: Element, pen: Pen, sight: Sight): "whole" | "part" | "none" {
  const until = performance.now() + MOST_MS
  const base = pen.getTransform()
  const range = document.createRange()
  let isFilled = false
  let isLate = false

  /** Halved until each part is in one line, which it is drawn in. */
  const write = (text: Text, from: number, to: number, ascent: number) => {
    range.setStart(text, from)
    range.setEnd(text, to)
    if (!isIn(range.getBoundingClientRect(), sight)) return
    const lines = range.getClientRects()
    if (lines.length > 1 && to - from > 1) {
      const middle = (from + to) >> 1
      write(text, from, middle, ascent)
      write(text, middle, to, ascent)
    } else if (lines[0]) {
      pen.fillText(text.data.slice(from, to).replace(/\s/g, " "), lines[0].left, lines[0].top + ascent)
      isFilled = true
    }
  }

  const picture = (source: CanvasImageSource, { left, top, width, height }: DOMRect) => {
    if (width === 0 || height === 0) return
    pen.drawImage(source, left, top, width, height)
    isFilled = true
  }

  const icon = (svg: SVGSVGElement) => {
    for (const shape of svg.querySelectorAll<SVGGraphicsElement>("path, rect, circle, ellipse, line, polyline")) {
      const place = shape.closest("defs, clipPath, mask") ? null : shape.getScreenCTM()
      if (!place) continue
      const path = outline(shape)
      const { fill, stroke, strokeWidth, opacity } = getComputedStyle(shape)
      pen.save()
      pen.setTransform(base.multiply(place))
      pen.globalAlpha *= Number(opacity)
      if (fill !== "none" && !fill.startsWith("url")) {
        pen.fillStyle = fill
        pen.fill(path)
      }
      if (stroke !== "none" && !stroke.startsWith("url")) {
        pen.strokeStyle = stroke
        pen.lineWidth = Number.parseFloat(strokeWidth)
        pen.lineCap = pen.lineJoin = "round"
        pen.stroke(path)
      }
      pen.restore()
    }
  }

  const draw = (element: Element) => {
    isLate ||= performance.now() > until
    if (isLate) return
    const style = getComputedStyle(element)
    if (style.display === "none" || style.opacity === "0") return
    const box = element.getBoundingClientRect()
    const isCut = style.overflowX !== "visible"
    // Without a size of its own, or with parts outside, its children say where they are.
    if (!isIn(box, sight) && (isCut || box.height > 0)) return
    pen.save()
    pen.globalAlpha *= Number(style.opacity)
    const isSeen = style.visibility === "visible"
    const round = () => {
      pen.beginPath()
      const corner = Math.min(Number.parseFloat(style.borderTopLeftRadius) || 0, box.height / 2, box.width / 2)
      pen.roundRect(box.left, box.top, box.width, box.height, corner)
    }
    if (isSeen && !isClear(style.backgroundColor)) {
      pen.fillStyle = style.backgroundColor
      round()
      pen.fill()
    }
    for (const [width, color, y] of [
      [style.borderTopWidth, style.borderTopColor, box.top],
      [style.borderBottomWidth, style.borderBottomColor, box.bottom - 1],
    ] as const) {
      if (!isSeen || width === "0px" || isClear(color)) continue
      pen.fillStyle = color
      pen.fillRect(box.left, y, box.width, 1)
    }
    if (isCut) {
      round()
      pen.clip()
    }
    if (element instanceof HTMLCanvasElement) {
      const last = lastOn(element)
      if (isSeen && element.width > 0) picture(last ?? element, box)
    } else if (element instanceof HTMLImageElement) {
      // One from elsewhere would lock the canvas.
      if (isSeen && element.naturalWidth > 0 && /^(data|blob):/.test(element.currentSrc)) picture(element, box)
    } else if (element instanceof SVGSVGElement) {
      if (isSeen) {
        icon(element)
        isFilled = true
      }
    } else {
      let ascent: number | undefined
      for (const child of inSight(element, sight)) {
        if (child instanceof Element) draw(child)
        else if (isSeen && child instanceof Text && child.data.trim()) {
          pen.font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`
          pen.fillStyle = style.color
          ascent ??= pen.measureText("x").fontBoundingBoxAscent
          write(child, 0, child.length, ascent)
        }
      }
    }
    pen.restore()
  }
  draw(root)
  return !isFilled ? "none" : isLate ? "part" : "whole"
}

function outline(shape: SVGGraphicsElement): Path2D {
  const number = (name: string) => Number(shape.getAttribute(name) ?? 0)
  const path = new Path2D(shape.getAttribute("d") ?? undefined)
  if (shape.localName === "rect")
    path.roundRect(number("x"), number("y"), number("width"), number("height"), number("rx") || number("ry"))
  if (shape.localName === "circle") path.arc(number("cx"), number("cy"), number("r"), 0, 2 * Math.PI)
  if (shape.localName === "ellipse")
    path.ellipse(number("cx"), number("cy"), number("rx"), number("ry"), 0, 0, 2 * Math.PI)
  if (shape.localName === "line") {
    path.moveTo(number("x1"), number("y1"))
    path.lineTo(number("x2"), number("y2"))
  }
  if (shape.localName === "polyline") path.addPath(new Path2D(`M${shape.getAttribute("points") ?? "0 0"}`))
  return path
}
