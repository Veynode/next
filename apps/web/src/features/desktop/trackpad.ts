/** A finger that is not further than this from where it came down has not moved. */
const STILL_PX = 6
/** With two, one is told before the other. So far the first may go before it counts as the only one that moves. */
const ALONE_PX = 32
/** A finger that is gone so soon and has not come further has only rolled over its tip: that is a tap as well. */
const ROLL_MS = 250
const ROLL_PX = 10
/** What is shorter is a tap. */
export const HOLD_MS = 450
/** A finger that is back so soon after a tap, and so near, goes on with it. */
export const AGAIN_MS = 300
const NEAR_PX = 40

type Point = { x: number; y: number }
type Finger = { from: Point; at: Point }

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
}

const apart = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)

/** How far the pointer goes for each px of a finger: slow ones are exact, and fast ones cross the screen. */
export const reachOf = (px: number, ms: number) => Math.min(2.5, 0.4 + (px / Math.max(8, ms)) * 1.4)

/**
 * Fingers on a surface that is a trackpad: one moves the pointer and clicks with a tap. Two scroll, zoom when they go
 * apart or together, and tap for the other button. `holds`: what makes one hold the button, that it has stayed for a
 * moment, or that it comes again right after a tap and moves. There three fingers hold it too.
 */
export function trackpad(does: Does, holds: "stays" | "again") {
  const fingers = new Map<number, Finger>()
  let most = 0
  let kind: "still" | "move" | "scroll" | "zoom" | "hold" | "done" = "still"
  let taps = false
  let rolls = false
  let roll: ReturnType<typeof setTimeout> | undefined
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
  const letGo = () => {
    clearTimeout(timer)
    clearTimeout(roll)
    if (kind === "hold") does.hold(false)
    kind = "done"
  }

  return {
    down(id: number, at: Point) {
      if (kind === "hold") return
      if (fingers.size === 0) {
        most = 0
        taps = true
        again = holds === "again" && last !== undefined && apart(last, at) < NEAR_PX
        rolls = holds === "again"
        clearTimeout(roll)
        roll = setTimeout(() => (rolls = false), ROLL_MS)
        clearTimeout(timer)
        timer = setTimeout(() => {
          taps = false
          if (holds !== "stays" || most > 1 || kind !== "still") return
          kind = "hold"
          does.hold(true)
        }, HOLD_MS)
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
        const isDrag = holds === "again" && most === 3
        const now = isDrag ? "hold" : most > 1 ? kindOfTwo() : again ? "hold" : "move"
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
      fingers.delete(id)
      if (lost) taps = false
      if (fingers.size > 0) return
      const rolled = rolls && !lost && kind === "move" && apart(finger.from, finger.at) <= ROLL_PX
      const tapped = rolled || (taps && kind === "still")
      letGo()
      clearTimeout(forget)
      last = tapped && most === 1 ? finger.at : undefined
      forget = setTimeout(() => (last = undefined), AGAIN_MS)
      if (tapped) does.click(most > 1 ? 3 : 1)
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
