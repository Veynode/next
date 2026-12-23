/** How far a finger strays before it scrolls. Much further, and iOS has begun to move the page behind the keyboard. */
const SLOP_PX = 3
/** A finger that rested this long selects text: see held-text.ts, and iOS's own. */
const HOLD_MS = 500
/** What a finger did in this time before it left says how fast it was. */
const FLING_MS = 80
/** It goes on for about this long, as iOS's own does, and stops when it is slower than this (px in a ms). */
const GLIDE_MS = 325
const LEAST_SPEED = 0.05

type At = { x: number; y: number }

/**
 * Scrolls with a finger what the browser cannot: a program that has the whole screen draws its own lines, so there is
 * nothing to scroll in the page. `onScroll`: by so many px towards the end, from where the finger came down.
 */
export class Finger {
  readonly #element: HTMLElement
  readonly #onScroll: (px: number, at: At) => void
  #listening: AbortController | undefined
  #from: (At & { time: number }) | undefined
  /** It scrolls, and since when it was where. */
  #trail: { y: number; time: number }[] | undefined
  #gliding = 0
  #touching: AbortController | undefined

  constructor(element: HTMLElement, onScroll: (px: number, at: At) => void) {
    this.#element = element
    this.#onScroll = onScroll
  }

  /** Only while it is needed: the browser's own scrolling waits for a listener that may refuse it. */
  listen(on: boolean): void {
    if (on === (this.#listening !== undefined)) return
    this.stop()
    this.#listening?.abort()
    this.#listening = undefined
    if (!on) return
    this.#listening = new AbortController()
    const { signal } = this.#listening
    this.#element.addEventListener("touchstart", (event) => this.#start(event), { passive: true, signal })
    this.#element.addEventListener("touchmove", (event) => this.#move(event), { passive: false, signal })
    this.#element.addEventListener("touchend", (event) => this.#end(event), { signal })
    this.#element.addEventListener("touchcancel", () => this.#letGo(), { signal })
  }

  /** It does not glide on. */
  stop(): void {
    cancelAnimationFrame(this.#gliding)
    this.#gliding = 0
    this.#letGo()
  }

  #start({ touches, timeStamp, target }: TouchEvent): void {
    const [touch] = touches
    const wasGliding = this.#gliding !== 0
    this.stop()
    if (!touch || touches.length > 1) return
    this.#from = { x: touch.clientX, y: touch.clientY, time: timeStamp }
    // The program draws its lines again as they move. The rest of the touch goes to the one it began on, which is gone.
    this.#touching = new AbortController()
    const { signal } = this.#touching
    const ifGone = (listener: (event: TouchEvent) => void) => (event: Event) =>
      this.#element.contains(event.target as Node) || listener(event as TouchEvent)
    target?.addEventListener(
      "touchmove",
      ifGone((event) => this.#move(event)),
      { passive: false, signal },
    )
    target?.addEventListener(
      "touchend",
      ifGone((event) => this.#end(event)),
      { signal },
    )
    target?.addEventListener(
      "touchcancel",
      ifGone(() => this.#letGo()),
      { signal },
    )
    // The tap that stops it is not one for the program.
    if (wasGliding) this.#trail = [{ y: touch.clientY, time: timeStamp }]
  }

  #move(event: TouchEvent): void {
    const [touch] = event.touches
    if (!touch || !this.#from) return
    if (event.touches.length > 1) return this.#letGo()
    const { clientX: x, clientY: y } = touch
    const { timeStamp: time } = event
    if (!this.#trail) {
      const [dx, dy] = [Math.abs(x - this.#from.x), Math.abs(y - this.#from.y)]
      if (Math.max(dx, dy) < SLOP_PX) return
      if (dx > dy || time - this.#from.time > HOLD_MS) return this.#letGo()
      this.#trail = [{ y, time }]
    }
    event.preventDefault()
    const last = this.#trail.at(-1)!
    this.#trail = [...this.#trail.filter((one) => time - one.time < FLING_MS), { y, time }]
    if (y !== last.y) this.#onScroll(last.y - y, this.#from)
  }

  #end(event: TouchEvent): void {
    const [trail, from] = [this.#trail, this.#from]
    this.#letGo()
    if (!trail || !from) return
    // No click after it.
    event.preventDefault()
    const speed = speedOf(trail, event.timeStamp)
    if (Math.abs(speed) >= LEAST_SPEED) this.#glide(speed, from)
  }

  #glide(speed: number, at: At): void {
    let now = speed
    let last = performance.now()
    const step = (time: number) => {
      const passed = Math.max(0, time - last)
      last = time
      this.#onScroll(now * passed, at)
      now *= Math.exp(-passed / GLIDE_MS)
      this.#gliding = Math.abs(now) < LEAST_SPEED ? 0 : requestAnimationFrame(step)
    }
    this.#gliding = requestAnimationFrame(step)
  }

  #letGo(): void {
    this.#touching?.abort()
    this.#touching = undefined
    this.#from = undefined
    this.#trail = undefined
  }
}

/** Px in a ms towards the end, as the finger left at `time`. One that had come to rest has none. */
export function speedOf(trail: { y: number; time: number }[], time: number): number {
  const recent = trail.filter((one) => time - one.time < FLING_MS)
  const [first, last] = [recent[0], recent.at(-1)]
  return first && last && last.time > first.time ? (first.y - last.y) / (last.time - first.time) : 0
}
