/** A finger that is not further than this from where it came down has not moved. */
const STILL_PX = 6
/** With two, one is told before the other. So far the first may go before it counts as the only one that moves. */
const ALONE_PX = 32
/** So long after the first finger others still land with it. */
const EARLY_MS = 250
/** A finger that is gone by then and has not come further has only rolled over its tip: that is a tap as well. */
const ROLL_PX = 10
/** What is shorter is a tap. */
export const HOLD_MS = 450
/** So far each of three fingers has gone when they have swiped. */
const SWIPE_PX = 60
/** And together so many times as far that way as to the side. */
const STRAIGHT = 1.5
/** A finger that is back so soon after a tap, and so near, goes on with it. */
export const AGAIN_MS = 300
const NEAR_PX = 40

type Point = { x: number; y: number }
type Finger = { from: Point; at: Point }
export type Way = "left" | "right" | "up" | "down"

type Does = {
  /** By so many px of the finger. */
  move: (x: number, y: number) => void
  scroll: (x: number, y: number) => void
  /** So many times as large. */
  zoom: (by: number) => void
  /** 1 left, 3 right. */
  click: (button: number) => void
  /** The left button goes down, and up again. */
  hold: (down: boolean) => void
  /** Three fingers went there and left. Without it they hold the button instead. */
  swipe?: ((way: Way) => void) | undefined
}

const apart = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)

/** How far the pointer goes for each px of a finger: slow ones are exact, and fast ones cross the screen. */
export const reachOf = (px: number, ms: number) => Math.min(2.5, 0.4 + (px / Math.max(8, ms)) * 1.4)

/**
 * Fingers on a surface that is a trackpad: one moves the pointer, clicks with a tap, and holds the button when it comes
 * again right after a tap and moves. Two scroll, zoom when they go apart or together, and tap for the other button.
 * Three that land together swipe, or hold the button. They have not swiped until they leave, so that who goes back has
 * done nothing.
 */
export function trackpad(does: Does) {
  const fingers = new Map<number, Finger>()
  let most = 0
  let kind: "still" | "move" | "scroll" | "zoom" | "hold" | "swipe" | "done" = "still"
  let taps = false
  let early = false
  let late: ReturnType<typeof setTimeout> | undefined
  let timer: ReturnType<typeof setTimeout> | undefined
  /** Where the last tap was, as long as another can go on with it. */
  let last: Point | undefined
  let forget: ReturnType<typeof setTimeout> | undefined
  let again = false

  const spread = (part: keyof Finger) => {
    const [a, b] = [...fingers.values()]
    return a && b ? apart(a[part], b[part]) : 0
  }
  const kindOfTwo = () => {
    const [a, b] = [...fingers.values()]
    if (!a || !b) return "scroll"
    const gone = [a, b].map(({ from, at }) => apart(from, at))
    if (Math.min(...gone) < 2 && Math.max(...gone) < ALONE_PX) return undefined
    const middle = apart(
      { x: (a.from.x + b.from.x) / 2, y: (a.from.y + b.from.y) / 2 },
      { x: (a.at.x + b.at.x) / 2, y: (a.at.y + b.at.y) / 2 },
    )
    // One that stays while the other goes moves the middle by half of it.
    return Math.abs(spread("at") - spread("from")) > middle ? "zoom" : "scroll"
  }
  /** Where they have all gone, if that is one way and far enough. */
  const wayOfAll = (): Way | undefined => {
    const gone = [...fingers.values()].map(({ from, at }) => ({ x: at.x - from.x, y: at.y - from.y }))
    const all = { x: gone.reduce((sum, { x }) => sum + x, 0), y: gone.reduce((sum, { y }) => sum + y, 0) }
    const [main, side] = Math.abs(all.x) > Math.abs(all.y) ? (["x", "y"] as const) : (["y", "x"] as const)
    if (Math.abs(all[main]) < Math.abs(all[side]) * STRAIGHT) return undefined
    const isBack = all[main] < 0
    if (gone.some((one) => (isBack ? -one[main] : one[main]) < SWIPE_PX)) return undefined
    if (main === "x") return isBack ? "left" : "right"
    return isBack ? "up" : "down"
  }
  const letGo = () => {
    clearTimeout(timer)
    clearTimeout(late)
    if (kind === "hold") does.hold(false)
    kind = "done"
  }

  return {
    down(id: number, at: Point) {
      if (kind === "hold") return
      // One that comes later, such as the edge of the hand while two scroll, is not meant. Nor is any after a swipe.
      if (fingers.size > 0 && kind === "done") return
      if (fingers.size > 1 && (!early || kind !== "still")) return
      if (fingers.size === 0) {
        most = 0
        taps = true
        again = last !== undefined && apart(last, at) < NEAR_PX
        early = true
        clearTimeout(late)
        late = setTimeout(() => (early = false), EARLY_MS)
        clearTimeout(timer)
        timer = setTimeout(() => (taps = false), HOLD_MS)
      }
      fingers.set(id, { from: at, at })
      most = Math.max(most, fingers.size)
      kind = "still"
      for (const finger of fingers.values()) finger.from = finger.at
    },
    move(id: number, at: Point) {
      const finger = fingers.get(id)
      if (!finger) return
      const [x, y] = [at.x - finger.at.x, at.y - finger.at.y]
      const before = spread("at")
      finger.at = at
      if (kind === "still") {
        if (apart(finger.from, at) < STILL_PX) return
        taps = false
        const ofThree = does.swipe ? "swipe" : "hold"
        const ofMore = most > 3 ? "done" : ofThree
        const now = most > 2 ? ofMore : most > 1 ? kindOfTwo() : again ? "hold" : "move"
        if (!now) return
        kind = now
        if (now === "hold") does.hold(true)
      }
      if (kind === "move" || kind === "hold") does.move(x / fingers.size, y / fingers.size)
      else if (kind === "scroll") does.scroll(-x / fingers.size, -y / fingers.size)
      else if (kind === "zoom" && before > 0 && fingers.size > 1) does.zoom(spread("at") / before)
    },
    /** `lost`: the system has taken the finger for something of its own. */
    up(id: number, lost: boolean) {
      const finger = fingers.get(id)
      if (!finger) return
      if (kind === "swipe") {
        const way = lost ? undefined : wayOfAll()
        kind = "done"
        if (way) does.swipe?.(way)
      }
      fingers.delete(id)
      if (lost) taps = false
      if (fingers.size > 0) return
      const rolled = early && !lost && kind === "move" && apart(finger.from, finger.at) <= ROLL_PX
      const tapped = rolled || (taps && kind === "still")
      letGo()
      clearTimeout(forget)
      last = tapped && most === 1 ? finger.at : undefined
      forget = setTimeout(() => (last = undefined), AGAIN_MS)
      if (tapped && most < 3) does.click(most > 1 ? 3 : 1)
    },
    /** Nobody listens to it any more. */
    end() {
      fingers.clear()
      clearTimeout(forget)
      last = undefined
      letGo()
    },
  }
}
