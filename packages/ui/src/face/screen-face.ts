import type { FaceAccessory, FaceHead } from "./avatar"

export type Mood = "idle" | "ack" | "thinking" | "working" | "observing" | "waiting" | "done" | "failed" | "inactive"

interface FaceSpec {
  head: FaceHead
  accessory: FaceAccessory
  color: string
  mood: Mood
  animated: boolean
  /** It peeks up from the bottom of its circle. Else it is the whole head, upright, which has only the idle mood. */
  peek: boolean
  /** It leans as it does when it peeks, without the circle: a group has one for all. */
  lean?: boolean | undefined
  seed?: string | undefined
}

const NEUTRAL = "#18181b"

type Point = [number, number]

function toHsl(hex: string): [number, number, number] {
  const [r = 0, g = 0, b = 0] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
  const max = Math.max(r, g, b),
    min = Math.min(r, g, b),
    l = (max + min) / 2
  if (max === min) return [0, 0, l]
  const d = max - min,
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min)
  const h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4
  return [h * 60, s, l]
}
const hsl = (h: number, s: number, l: number) =>
  `hsl(${Math.round(((h % 360) + 360) % 360)} ${Math.round(Math.min(1, s) * 100)}% ${Math.round(Math.max(0, Math.min(1, l)) * 100)}%)`
function toward(h: number, target: number, deg: number) {
  const d = ((target - h + 540) % 360) - 180
  return h + Math.sign(d) * Math.min(Math.abs(d), deg)
}
function phase(seed: string) {
  let h = 2166136261
  for (const c of seed) h = Math.imul(h ^ c.charCodeAt(0), 16777619)
  return ((h >>> 0) % 1000) / 1000
}
function superellipse(n: number, a: number, b: number, cx: number, cy: number) {
  const pts: string[] = []
  for (let i = 0; i < 96; i++) {
    const th = (i / 96) * Math.PI * 2,
      c = Math.cos(th),
      s = Math.sin(th)
    pts.push(
      `${(cx + a * Math.sign(c) * Math.abs(c) ** (2 / n)).toFixed(2)} ${(cy + b * Math.sign(s) * Math.abs(s) ** (2 / n)).toFixed(2)}`,
    )
  }
  return `M${pts.join("L")}Z`
}
function rr(x: number, y: number, w: number, h: number, radius: number) {
  const r = Math.max(0, Math.min(radius, w / 2, h / 2))
  return `M${x + r} ${y}H${x + w - r}A${r} ${r} 0 0 1 ${x + w} ${y + r}V${y + h - r}A${r} ${r} 0 0 1 ${x + w - r} ${y + h}H${x + r}A${r} ${r} 0 0 1 ${x} ${y + h - r}V${y + r}A${r} ${r} 0 0 1 ${x + r} ${y}Z`
}

function sePts(n: number, a: number, b: number, cx: number, cy: number, N = 120): Point[] {
  const pts: Point[] = []
  for (let i = 0; i < N; i++) {
    const t = (i / N) * Math.PI * 2,
      c = Math.cos(t),
      s = Math.sin(t)
    pts.push([cx + a * Math.sign(c) * Math.abs(c) ** (2 / n), cy + b * Math.sign(s) * Math.abs(s) ** (2 / n)])
  }
  return pts
}
function arcPts(cx: number, cy: number, r: number, a0: number, a1: number, steps = 12): Point[] {
  const pts: Point[] = []
  for (let i = 0; i <= steps; i++) {
    const a = ((a0 + ((a1 - a0) * i) / steps) * Math.PI) / 180
    pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a)])
  }
  return pts
}
const rrPts = (x: number, y: number, w: number, h: number, r: number): Point[] => [
  ...arcPts(x + w - r, y + r, r, -90, 0),
  ...arcPts(x + w - r, y + h - r, r, 0, 90),
  ...arcPts(x + r, y + h - r, r, 90, 180),
  ...arcPts(x + r, y + r, r, 180, 270),
]
function eggPts(N = 120): Point[] {
  const pts: Point[] = []
  for (let i = 0; i < N; i++) {
    const t = (i / N) * Math.PI * 2
    pts.push([32 + 28 * Math.cos(t) * (1 + 0.1 * Math.sin(t)), 33 + 29.5 * Math.sin(t)])
  }
  return pts
}
const domePts = (): Point[] => [
  ...arcPts(32, 31, 29, 180, 360, 30),
  ...arcPts(47.5, 45.5, 13.5, 0, 90),
  ...arcPts(16.5, 45.5, 13.5, 90, 180),
]
function cloudPts(N = 180): Point[] {
  const box = (x: number, y: number) => {
    const qx = Math.abs(x - 32) - 26 + 14,
      qy = Math.abs(y - 44) - 14 + 14
    return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - 14
  }
  const puff = (cx: number, cy: number, r: number) => (x: number, y: number) => Math.hypot(x - cx, y - cy) - r
  const parts = [box, puff(16, 31, 11.5), puff(32, 22, 14.5), puff(48, 31, 11.5), puff(9, 44, 8.5), puff(55, 44, 8.5)]
  const smin = (a: number, b: number, k = 2.5) => {
    const h = Math.max(k - Math.abs(a - b), 0) / k
    return Math.min(a, b) - h * h * k * 0.25
  }
  const sdf = (x: number, y: number) => parts.reduce((d, f) => smin(d, f(x, y)), Infinity)
  const pts: Point[] = []
  for (let i = 0; i < N; i++) {
    const t = (i / N) * Math.PI * 2,
      c = Math.cos(t),
      s = Math.sin(t)
    let r = 44
    while (r > 0 && sdf(32 + c * r, 38 + s * r) > 0) r -= 0.25
    let lo = r,
      hi = r + 0.25
    for (let k = 0; k < 12; k++) {
      const m = (lo + hi) / 2
      if (sdf(32 + c * m, 38 + s * m) > 0) hi = m
      else lo = m
    }
    pts.push([32 + c * lo, 38 + s * lo])
  }
  return pts
}
interface HeadShape {
  pts: Point[]
  path: string
  top: number
  bottom: number
  hl: [number, number, number]
  se?: boolean
  face?: number
}
function head(pts: Point[], extra: { se?: boolean; face?: number } = {}): HeadShape {
  const ys = pts.map((p) => p[1]),
    top = Math.min(...ys),
    bottom = Math.max(...ys),
    cy = (top + bottom) / 2
  let best: Point = pts[0] ?? [32, 32],
    score = -Infinity
  for (const [x, y] of pts) {
    const dx = x - 32,
      dy = y - cy,
      len = Math.hypot(dx, dy) || 1,
      sc = (-0.64 * dx - 0.77 * dy) / len
    if (sc > score) {
      score = sc
      best = [x, y]
    }
  }
  return {
    pts,
    path: "M" + pts.map(([x, y]) => `${x.toFixed(2)} ${y.toFixed(2)}`).join("L") + "Z",
    top,
    bottom,
    hl: [32 + (best[0] - 32) * 0.74, cy + (best[1] - cy) * 0.74, -38],
    ...extra,
  }
}
const HEAD_BUILDERS: Record<FaceHead, () => HeadShape> = {
  soft: () => head(sePts(3.2, 29.5, 26.5, 32, 34), { se: true }),
  round: () => head(sePts(2, 29.5, 29.5, 32, 32)),
  pill: () => head(rrPts(1.5, 12, 61, 44, 22)),
  egg: () => head(eggPts()),
  dome: () => head(domePts()),
  wide: () => head(sePts(5, 31, 22.5, 32, 34.5), { se: true }),
  box: () => head(sePts(6.5, 27.5, 28.5, 32, 33), { se: true }),
  cloud: () => head(cloudPts(), { face: 0.86 }),
}
const headCache = new Map<FaceHead, HeadShape>()
export function headShape(name: FaceHead): HeadShape {
  let shape = headCache.get(name)
  if (!shape) headCache.set(name, (shape = HEAD_BUILDERS[name]()))
  return shape
}
function surfaceY(H: HeadShape, x: number) {
  let y = Infinity
  const p = H.pts
  for (let i = 0; i < p.length; i++) {
    const [x1, y1] = p[i] ?? [0, 0],
      [x2, y2] = p[(i + 1) % p.length] ?? [0, 0]
    if ((x1 - x) * (x2 - x) <= 0 && x1 !== x2) y = Math.min(y, y1 + ((x - x1) / (x2 - x1)) * (y2 - y1))
  }
  return y === Infinity ? H.top : y
}
const FIT: Partial<Record<FaceAccessory, { room?: number; wide?: boolean }>> = {
  antenna: { room: 16 },
  twin: { room: 15 },
  sprout: { room: 13 },
  leaf: { room: 15 },
  cat: { room: 13 },
  beret: { room: 11 },
  propeller: { room: 16 },
  bow: { room: 10 },
  ears: { wide: true },
  headphones: { wide: true, room: 9 },
}
function screenTone(h: number, s: number) {
  if (s < 0.12) return "#17181d"
  if (h >= 345 || h < 70) return s < 0.45 ? hsl(192, 0.38, 0.12) : hsl(228, 0.45, 0.14)
  if (h < 140) return hsl(200, 0.4, 0.12)
  if (h < 190) return hsl(toward(h, 195, 25), 0.45, 0.115)
  if (h < 290) return hsl(h, 0.45, 0.13)
  return hsl(toward(h, 305, 10), 0.4, 0.12)
}

const POSES: Partial<Record<Mood, Point>> = {
  idle: [1.2, -0.8],
  ack: [1.2, -0.8],
  thinking: [2.2, -2.4],
  observing: [-3, 0],
  waiting: [0.6, -0.4],
}

export function tileTint(color: string): [lit: string, ground: string] {
  const [h, s] = toHsl(color)
  if (color.toLowerCase() === NEUTRAL) return ["#f4f4f6", "#e3e3e7"]
  return [hsl(h, s * 0.75, 0.965), hsl(h, s * 0.7, 0.9)]
}

export function screenFace({ head: headName, accessory, color, mood, animated, peek, lean, seed }: FaceSpec) {
  const H = headShape(headName)
  const topKey = ["ears", "headphones", "glasses"].includes(accessory) ? "none" : accessory
  const sideKey = ["ears", "headphones", "glasses"].includes(accessory) ? accessory : "none"

  const [h, s, l] = toHsl(color)
  const mono = color.toLowerCase() === NEUTRAL
  const base = mono ? "#1d1d21" : color
  const shade = mono ? "#0c0c0e" : hsl(toward(h, 250, 6), s * 0.95, l - 0.1)
  const screen = mono ? "#f4f4f6" : screenTone(h, s)
  const ink = mono ? "#18181b" : hsl(h, s * 0.9, 0.93)
  const lamp = mono ? "#ffffff" : hsl(h, Math.min(1, s * 1.1), Math.min(0.88, l + 0.3))
  const blushOpacity = ({ done: 0.85, failed: 0, inactive: 0.25 } as Partial<Record<Mood, number>>)[mood] ?? 0.5

  const S = { x: 10, y: 18, w: 44, h: 30 }
  const eyeW = 4.8,
    eyeH = 13
  const gap = 6.5,
    cy = 34.5,
    sw3 = 2.6
  const L = 32 - gap,
    R = 32 + gap

  const pill = (x: number, grow = 1) => {
    const hh = eyeH * grow,
      ex = x - eyeW / 2,
      ey = cy - hh / 2
    return `<rect x="${ex}" y="${ey}" width="${x + eyeW / 2 - ex}" height="${cy + hh / 2 - ey}" rx="${eyeW / 2}"/>`
  }
  const stroke = (d: string) =>
    `<g stroke="${ink}" stroke-width="${sw3}" stroke-linecap="round" stroke-linejoin="round" fill="none"><path d="${d}"/></g>`
  let eyes: string
  switch (mood) {
    case "done":
      eyes = stroke(`M${L - 3.4} ${cy + 1.5}a3.6 3.6 0 0 1 6.8 0M${R - 3.4} ${cy + 1.5}a3.6 3.6 0 0 1 6.8 0`)
      break
    case "failed":
      eyes = stroke(`M${L - 2.6} ${cy - 2.6}l5.2 5.2m0-5.2l-5.2 5.2M${R - 2.6} ${cy - 2.6}l5.2 5.2m0-5.2l-5.2 5.2`)
      break
    case "inactive":
      eyes = stroke(`M${L - 3.4} ${cy - 0.5}a3.6 3.2 0 0 0 6.8 0M${R - 3.4} ${cy - 0.5}a3.6 3.2 0 0 0 6.8 0`)
      break
    case "working":
      eyes =
        stroke(`M${L - 2.4} ${cy - 4}L${L + 2.2} ${cy}L${L - 2.4} ${cy + 4}`) +
        `<rect class="cursor" x="${R - 3.4}" y="${cy + 4 - sw3 / 2}" width="6.8" height="${sw3}" rx="${sw3 / 2}" fill="${ink}"/>`
      break
    case "waiting":
      eyes = `<g fill="${ink}">${pill(L, 1.08)}${pill(R, 1.08)}</g>`
      break
    default:
      eyes = `<g fill="${ink}">${pill(L)}${pill(R)}</g>`
  }
  const pose = peek || lean ? POSES[mood] : undefined
  const at = pose ? ` transform="translate(${pose[0]} ${pose[1]})"` : ""

  const blush = blushOpacity
    ? `<g fill="#ff8fb3" opacity="${blushOpacity}"><ellipse cx="${32 - 13.5}" cy="42.6" rx="3.4" ry="1.9"/><ellipse cx="${32 + 13.5}" cy="42.6" rx="3.4" ry="1.9"/></g>`
    : ""
  const dots =
    mood === "thinking"
      ? `<g fill="${ink}"><circle class="dot" cx="28" cy="43.4" r="1.25"/><circle class="dot d2" cx="32" cy="43.4" r="1.25"/><circle class="dot d3" cx="36" cy="43.4" r="1.25"/></g>`
      : ""
  const gr = 5.5,
    gy = eyeH / 2 + 1.7,
    grx = 2.2
  const frame = (x: number) => `<rect x="${x - gr}" y="${cy - gy}" width="${gr * 2}" height="${gy * 2}" rx="${grx}"/>`
  const ty = cy - gy + 2.5
  const frames = `${frame(L)}${frame(R)}<path d="M${L + gr} ${cy - 2}H${R - gr}M${L - gr} ${ty}H${S.x + 1.5}M${R + gr} ${ty}H${S.x + S.w - 1.5}" stroke-linecap="round"/>`
  const rim = mono ? "#000" : "#fff"
  const glasses =
    sideKey !== "glasses"
      ? ""
      : `<g fill="none" stroke="#000" stroke-opacity=".35" stroke-width="1.6" transform="translate(.45 .6)">${frames}</g>` +
        `<g fill="${rim}" fill-opacity=".06" stroke="${rim}" stroke-width="1.6">${frames}</g>`
  const face = `<g class="face"><g${at}><g class="look"><g class="eyes">${eyes}</g></g></g>${dots}${blush}${glasses}</g>`

  const [hx, hy, ha] = H.hl
  const outline = `<path d="${H.path}" fill="none" stroke="#000" stroke-opacity="${mono ? 0.12 : 0.07}" stroke-width=".5"/>`
  const headShapes =
    `<path d="${H.path}" fill="${base}"/>` +
    `<g clip-path="url(#hc)"><ellipse cx="32" cy="${H.bottom + 4}" rx="36" ry="11" fill="${shade}" opacity=".5"/></g>` +
    outline +
    `<rect x="${hx - 4}" y="${hy - 1.7}" width="8" height="3.4" rx="1.7" transform="rotate(${ha} ${hx} ${hy})" fill="#fff" opacity="${mono ? 0.22 : 0.42}"/>`
  const screenPath = H.se
    ? superellipse(3.2, S.w / 2, S.h / 2, S.x + S.w / 2, S.y + S.h / 2)
    : rr(S.x, S.y, S.w, S.h, 13)
  const screenShapes =
    `<path d="${screenPath}" fill="${screen}"/>` +
    `<circle cx="${S.x + 5.2}" cy="${S.y + 4.6}" r="1.3" fill="${mono ? "#000" : "#fff"}" opacity="${mono ? 0.08 : 0.22}"/>`

  const fit = { room: Math.max(FIT[topKey]?.room ?? 0, FIT[sideKey]?.room ?? 0), wide: FIT[sideKey]?.wide ?? false }
  const room = fit.room
  let sc = room ? Math.min(0.9, (63 - room) / (H.bottom - H.top)) : 1
  if (fit.wide) sc = Math.min(sc, 0.86)
  const oy = room ? room - 34 - (H.top - 34) * sc : sc < 1 ? 1 : 0
  const top = H.top
  const local = (y: number) => 34 + (y - 34 - oy) / sc
  const surf = (x: number) => surfaceY(H, x)
  const warm = h < 60 || h > 300
  let behind = "",
    front = ""
  const deep = mono ? "#000000" : hsl(toward(h, 250, 10), s, Math.max(0, l - 0.22))
  const solid = (shapes: string, fill: string, edge: string) =>
    `<g fill="${edge}" transform="translate(.55 .85)">${shapes}</g><g fill="${fill}">${shapes}</g>`
  const shine = (d: string, w = 1, op = 0.55) =>
    `<path d="${d}" fill="none" stroke="#fff" stroke-opacity="${op}" stroke-width="${w}" stroke-linecap="round"/>`
  const bead = (x: number, y: number, r: number) =>
    `<circle class="lamp" cx="${x}" cy="${y}" r="${r + 3}" fill="${lamp}"/>` +
    solid(`<circle cx="${x}" cy="${y}" r="${r}"/>`, lamp, deep) +
    `<circle cx="${x - r * 0.32}" cy="${y - r * 0.34}" r="${r * 0.26}" fill="#fff" opacity=".9"/>`
  const cap = (x: number, y: number, w: number) =>
    solid(`<rect x="${x - w / 2}" y="${y - 1.8}" width="${w}" height="3.6" rx="1.8"/>`, shade, deep) +
    shine(`M${x - w / 2 + 1.6} ${y - 0.9}h${w * 0.3}`, 0.9, 0.5)
  if (topKey === "antenna") {
    const tip: Point = [40, Math.max(top - 12.5, local(5))]
    behind =
      `<g class="stalk" style="transform-origin:32px ${top}px">` +
      `<path d="M32 ${top + 2}C32 ${top - 4} 35 ${tip[1] + 6} ${tip[0] - 1.6} ${tip[1] + 2.6}" fill="none" stroke="${shade}" stroke-width="2.6" stroke-linecap="round"/>` +
      bead(tip[0], tip[1], 4.2) +
      `</g>`
    front = cap(32, top + 0.6, 8)
  } else if (topKey === "twin") {
    const ty = Math.max(surf(26) - 11, local(4.5))
    const stalk = (x0: number, x1: number) =>
      `<g class="stalk" style="transform-origin:${x0}px ${surf(x0)}px"><path d="M${x0} ${surf(x0) + 2}Q${x0 - (x0 - x1) * 0.2} ${surf(x0) - 5} ${x1} ${ty + 2}" fill="none" stroke="${shade}" stroke-width="2.2" stroke-linecap="round"/>` +
      bead(x1, ty, 2.9) +
      `</g>`
    behind = stalk(25, 20.5) + stalk(39, 43.5)
    front = cap(25, surf(25) + 0.8, 5.6) + cap(39, surf(39) + 0.8, 5.6)
  } else if (topKey === "sprout") {
    const t = Math.max(top, local(11.5))
    const d = `M31 ${top + 3}C30 ${t - 5} 37.5 ${t - 9.5} 39.2 ${t - 5}C40 ${t - 2.2} 36.4 ${t - 1.2} 35.8 ${t - 3.8}`
    behind =
      `<path d="${d}" fill="none" stroke="${shade}" stroke-width="3" stroke-linecap="round"/>` +
      `<path d="${d}" fill="none" stroke="${base}" stroke-opacity=".55" stroke-width=".9" stroke-linecap="round" transform="translate(-.45 -.45)"/>`
  } else if (topKey === "leaf") {
    const leaf = `<path d="M0 0C2.4-3.1 6.9-3.3 9.2 0C6.9 3.3 2.4 3.1 0 0Z"/>`
    const rib = `<path d="M1.2 0H7.6" stroke="#2f9a52" stroke-opacity=".55" stroke-width=".7" stroke-linecap="round"/>`
    const one = (x: number, y: number, a: number, kk: number, c: string) =>
      `<g transform="translate(${x} ${y}) rotate(${a}) scale(${kk})">${solid(leaf, c, "#2f9a52")}${rib}</g>`
    behind =
      `<g class="stalk" style="transform-origin:32px ${top}px"><path d="M32 ${top + 2}Q31.4 ${top - 3} 32.2 ${top - 6}" fill="none" stroke="#2f9a52" stroke-width="1.8" stroke-linecap="round"/>` +
      one(32.1, top - 5.6, 208, 0.92, "#58cc70") +
      one(32.3, top - 6, -28, 1.08, "#72dc88") +
      `</g>`
  } else if (topKey === "cat") {
    const ear = (m: boolean) => {
      const X = (x: number) => (m ? 64 - x : x)
      const tipY = Math.min(surf(10), surf(25)) - 8.5
      const outer = `<path d="M${X(9.5)} ${surf(9.5) + 5}L${X(12.5)} ${tipY}L${X(25)} ${surf(25) + 3}Z" stroke-width="3" stroke-linejoin="round"/>`
      return (
        `<g fill="${deep}" stroke="${deep}" transform="translate(.55 .85)">${outer}</g>` +
        `<g fill="${base}" stroke="${base}">${outer}</g>` +
        `<path d="M${X(13)} ${surf(13) + 3}L${X(14.2)} ${tipY + 4.5}L${X(21)} ${surf(21) + 2}Z" fill="#ffadc9" stroke="#ffadc9" stroke-width="1.4" stroke-linejoin="round"/>` +
        `<path d="M${X(14.6)} ${surf(14.6) + 1}L${X(15.2)} ${tipY + 7}L${X(18.6)} ${surf(18.6) + 1}Z" fill="#ff8fb3" stroke="#ff8fb3" stroke-width=".8" stroke-linejoin="round"/>` +
        shine(`M${X(11.4)} ${tipY + 7}L${X(12.4)} ${tipY + 2.4}`, 0.9, 0.45)
      )
    }
    behind = ear(false) + ear(true)
  } else if (topKey === "beret") {
    const cx = 37,
      cyb = surf(37) + 1
    const [c, cd] = mono ? ["#efe6d6", "#cbbfa8"] : warm ? ["#2f3a8f", "#1d2566"] : ["#e8434f", "#b52c38"]
    front =
      `<g transform="rotate(12 ${cx} ${cyb})">` +
      `<ellipse cx="${cx}" cy="${cyb + 1.9}" rx="14.6" ry="4.4" fill="${cd}"/>` +
      `<ellipse cx="${cx}" cy="${cyb}" rx="15.5" ry="6" fill="${c}"/>` +
      `<path d="M${cx - 13.6} ${cyb + 1.4}Q${cx} ${cyb + 5.6} ${cx + 13.6} ${cyb + 1.4}" fill="none" stroke="${cd}" stroke-width=".7" stroke-dasharray="1.2 1.1" opacity=".8"/>` +
      shine(`M${cx - 10.5} ${cyb - 2.4}Q${cx - 3.5} ${cyb - 6} ${cx + 3.5} ${cyb - 5.2}`, 1.3, 0.3) +
      `<rect x="${cx + 0.2}" y="${cyb - 8.6}" width="2.2" height="3.6" rx="1.1" fill="${c}" transform="rotate(20 ${cx + 1.3} ${cyb - 6.8})"/></g>`
  } else if (topKey === "propeller") {
    const y0 = Math.max(surf(22), surf(42)) + 2,
      yc = top - 9,
      domeY = 0.5 * y0 + 0.5 * yc,
      by = Math.max(domeY - 4, local(3.5))
    const domeD = `M22 ${y0}Q32 ${yc} 42 ${y0}Z`
    const blade = (x: number, c: string, cd: string) =>
      solid(`<ellipse cx="${x}" cy="${by}" rx="5.2" ry="1.7"/>`, c, cd)
    front =
      `<clipPath id="pc"><path d="${domeD}"/></clipPath>` +
      `<g clip-path="url(#pc)"><rect x="21" y="${yc}" width="7" height="${y0 - yc + 1}" fill="#ffb337"/><rect x="28" y="${yc}" width="4" height="${y0 - yc + 1}" fill="#ff405d"/><rect x="32" y="${yc}" width="4" height="${y0 - yc + 1}" fill="#328cff"/><rect x="36" y="${yc}" width="7" height="${y0 - yc + 1}" fill="#00c879"/></g>` +
      `<rect x="21.4" y="${y0 - 1.6}" width="21.2" height="2.6" rx="1.3" fill="#f4f4f6"/>` +
      shine(`M25 ${y0 - 3}Q27.5 ${domeY + 1.2} 31 ${domeY + 0.6}`, 1, 0.5) +
      `<path d="M32 ${domeY + 0.4}V${by}" stroke="#55555c" stroke-width="1.5" stroke-linecap="round"/>` +
      `<g class="prop" style="transform-origin:32px ${by}px">${blade(26.8, "#328cff", "#1f64c2")}${blade(37.2, "#ff405d", "#c42a42")}</g>` +
      `<circle cx="32" cy="${by}" r="1.5" fill="#55555c"/>` +
      `<circle cx="31.6" cy="${by - 0.4}" r=".45" fill="#fff" opacity=".8"/>`
  } else if (topKey === "bow") {
    const bx = 45.5,
      by = surf(45.5) + 1.5
    const pinkHead = !mono && h > 295 && h < 350
    const [c1, c2] = pinkHead ? ["#ffd34d", "#e9a915"] : ["#ff6b9a", "#e0487a"]
    const loop = `<path d="M0 0C-2-4.6-8.6-5.2-8.6 0C-8.6 5.2-2 4.6 0 0Z"/>`
    const fold = `<path d="M0 0C-1.4-2.2-4.4-2.5-5 0C-4.4 2.5-1.4 2.2 0 0Z"/>`
    front =
      `<g transform="translate(${bx} ${by}) rotate(24)">` +
      `<path d="M-.8 .8L-3 6.6L-1 6.1L0 7.4L.9 .8Z" fill="${c2}"/><path d="M.8 .8L3 6.6L1 6.1L0 7.4L-.9 .8Z" fill="${c2}"/>` +
      solid(loop, c1, c2) +
      `<g transform="scale(-1 1)">${solid(loop, c1, c2)}</g>` +
      `<g fill="${c2}" opacity=".55">${fold}<g transform="scale(-1 1)">${fold}</g></g>` +
      shine(`M-6.8-1.8Q-5.6-3.8-3.4-3.4`, 0.9, 0.5) +
      `<rect x="-2" y="-2.4" width="4" height="4.8" rx="1.7" fill="${c2}"/>` +
      `<rect x="-1.2" y="-1.7" width="1.4" height="1.4" rx=".7" fill="#fff" opacity=".45"/>` +
      `</g>`
  }
  if (sideKey === "ears") {
    const ear = (x: number, m: boolean) =>
      solid(`<rect x="${x}" y="26.5" width="7.4" height="16" rx="3.7"/>`, shade, deep) +
      `<circle cx="${x + 3.7}" cy="34.5" r="2.1" fill="${deep}"/><circle cx="${x + 3.2}" cy="34" r=".6" fill="#fff" opacity=".4"/>` +
      shine(`M${x + (m ? 5.3 : 2.1)} 29.2v3`, 0.9, 0.4)
    behind += ear(0.3, false) + ear(56.3, true)
  } else if (sideKey === "headphones") {
    const [g, ge] = mono ? ["#dcdce2", "#b3b3bc"] : ["#2b2c33", "#16171b"]
    const band = `M5 30C5 ${top - 12.5} 59 ${top - 12.5} 59 30`
    behind =
      `<path d="${band}" fill="none" stroke="${g}" stroke-width="2.3" stroke-linecap="round"/>` +
      `<path d="${band}" fill="none" stroke="#fff" stroke-opacity=".22" stroke-width=".7" stroke-linecap="round" transform="translate(0 .9)" pathLength="100" stroke-dasharray="0 22 30 100"/>` +
      behind
    const cup = (x: number, m: boolean) =>
      solid(`<rect x="${x}" y="26.5" width="7.4" height="15.5" rx="3.7"/>`, g, ge) +
      `<rect x="${x + (m ? 1.3 : 2.9)}" y="29" width="3.2" height="10.5" rx="1.6" fill="${lamp}"/>` +
      shine(`M${x + (m ? 5.4 : 2)} 28.8v2.6`, 0.8, 0.3)
    const mic =
      `<path d="M4.2 41.5Q5.2 48.8 13.4 48.8" fill="none" stroke="${g}" stroke-width="1.5" stroke-linecap="round"/>` +
      solid(`<rect x="12.4" y="47" width="4.4" height="3.6" rx="1.8"/>`, g, ge) +
      `<circle class="lamp" cx="15.9" cy="48.8" r="1.6" fill="${lamp}"/><circle cx="15.9" cy="48.8" r=".7" fill="${lamp}"/>`
    front = cup(-0.6, false) + cup(57.2, true) + mic + front
  }
  const scale = sc !== 1 || oy ? ` transform="translate(32 ${34 + oy}) scale(${sc}) translate(-32 -34)"` : ""

  const badge =
    mood === "waiting"
      ? `<g class="badge"><circle cx="52.5" cy="13" r="7.2" fill="#ffb337"/>` +
        `<path d="M50.3 11.2a2.3 2.3 0 1 1 3.3 2.1c-.8.4-1.1.9-1.1 1.7" fill="none" stroke="#2a1a00" stroke-width="1.7" stroke-linecap="round"/><circle cx="52.5" cy="17.6" r="1" fill="#2a1a00"/>` +
        `</g>`
      : ""
  const spark =
    mood === "ack"
      ? `<path class="spark" d="M53 5.5Q53.8 10.2 58.5 11Q53.8 11.8 53 16.5Q52.2 11.8 47.5 11Q52.2 10.2 53 5.5Z" fill="${mono ? "#18181b" : lamp}"/>`
      : ""
  const zz =
    mood === "inactive"
      ? `<path class="zz" d="M48 10h4l-4 4.4h4" fill="none" stroke="#737373" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>`
      : ""

  const faceGroup = H.face
    ? `<g transform="translate(32 38) scale(${H.face}) translate(-32 -38)">${screenShapes}${face}</g>`
    : screenShapes + face
  let body = `<g${scale}><g class="head">${behind}${headShapes}${faceGroup}${front}</g></g>`
  let tile = "",
    defs = `<clipPath id="hc"><path d="${H.path}"/></clipPath>`
  if (peek || lean) {
    const shadow = `<g transform="translate(2.4 3)"><g${scale}><path d="${H.path}" fill="${mono ? "#000" : hsl(h, s * 0.6, 0.32)}" opacity="0.2" filter="url(#sh)"/></g></g>`
    body = `<g class="peek"><g transform="rotate(-14 32 44) translate(-3 8.5)">${shadow}${body}</g></g>`
    defs += `<filter id="sh" x="-.2" y="-.2" width="1.4" height="1.4"><feGaussianBlur stdDeviation="1.8"/></filter>`
  }
  if (peek) {
    const [lit, bg] = tileTint(color)
    body = `<g clip-path="url(#tile)">${body}</g>`
    tile = `<circle cx="32" cy="32" r="32" fill="url(#tl)"/>`
    defs +=
      `<clipPath id="tile"><circle cx="32" cy="32" r="32"/></clipPath>` +
      `<radialGradient id="tl" cx=".74" cy=".22" r=".9"><stop offset="0" stop-color="${lit}"/><stop offset=".75" stop-color="${bg}"/></radialGradient>`
  }
  let offset = phase(seed ?? "") * 5
  if (offset > 2.4 && offset < 2.9) offset -= 0.6
  // Its styles are in styles/face.css.
  const name = `bot-face m-${mood}${animated ? " moves" : ""}`
  const delay = animated && seed ? ` style="--face-delay:-${offset.toFixed(2)}s"` : ""
  const box = lean ? "-12 -8 88 88" : "0 0 64 64"
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${box}" class="${name}"${delay}><defs>${defs}</defs>${tile}${body}${badge}${spark}${zz}</svg>`
}
