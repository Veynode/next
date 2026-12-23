import {
  clamp,
  fitted,
  give,
  giveScale,
  glided,
  leaves,
  mix,
  type Moving,
  type Point,
  reachOf,
  restOf,
  scaledAt,
  scalesOf,
  type Size,
  Speedometer,
  sprung,
  turnOf,
  ungive,
  ungiveScale,
  type View,
  WHOLE,
} from "./picture-math"

/** Between two pictures while they move, in px. */
const GAP = 20
/** From here on a finger that is down drags; until then it may still tap. */
const SLOP = { touch: 8, mouse: 4 }
const TAP_MS = 400
/** For so long a tap may be the first of two. */
const DOUBLE_MS = 280
const DOUBLE_PX = 44
/** A tap this near the side turns to the next picture, up to an eighth of the stage. */
const SIDE_PX = 64
/** Pulled up or down as far as this, the page behind is all there; the bars are gone a little sooner. */
const GROUND_PX = 80
const BARS_PX = 50
/** How soon the springs are there, by the ms (see `sprung`). */
const PACE = { turn: 0.016, zoom: 0.018, bounce: 0.012, fly: 0.02 }
/** Px in a ms: slower than the one nobody sees that it moves, slower than the other it stops. */
const SEEN = 0.05
/** What is around a picture is this much larger by its borders, in px. */
const BORDERS = 3
const STILL = 0.02
/** For so long a wheel that turned to another picture does nothing more. */
const WHEEL_REST_MS = 160

/** One number that is set by a finger, or goes somewhere by itself. */
class Track implements Moving {
  at: number
  speed = 0
  #to: { goal: number; pace: number } | { least: number; most: number } | undefined

  constructor(
    at: number,
    /** As good as there. */
    private readonly near: number,
    private readonly still: boolean,
  ) {
    this.at = at
  }

  get moving(): boolean {
    return this.#to !== undefined
  }

  set(at: number): void {
    this.at = at
    this.speed = 0
    this.#to = undefined
  }

  spring(goal: number, pace: number, speed = this.speed): void {
    if (this.still) return this.set(goal)
    this.speed = speed
    this.#to = { goal, pace }
  }

  /** On with this speed until it runs out, and back from past either end. */
  fling(speed: number, least: number, most: number): void {
    if (this.still) return this.set(clamp(this.at, least, most))
    this.speed = speed
    this.#to = { least, most }
  }

  step(ms: number): void {
    const to = this.#to
    if (!to) return
    if ("goal" in to) {
      const next = sprung(this, to.goal, to.pace, ms)
      if (Math.abs(next.at - to.goal) < this.near && Math.abs(next.speed) * 16 < this.near) return this.set(to.goal)
      this.at = next.at
      this.speed = next.speed
    } else if (this.at < to.least || this.at > to.most) {
      this.spring(clamp(this.at, to.least, to.most), PACE.bounce)
      this.step(ms)
    } else {
      const next = glided(this, ms)
      this.at = next.at
      this.speed = next.speed
      if (Math.abs(next.speed) < STILL) this.set(next.at)
    }
  }
}

/** Where a picture is on the page, from the middle of the stage. `part`: which of it is seen there, 0 to 1. */
type Spot = Point & Size & { radius: number; part: Point }

/**
 * What the fingers do now. `wait`: not known yet. `turn`: the row of pictures goes along. `pull`: up or down, off the
 * stage. `move`: a picture that is closer. `pinch`: two fingers. `rest`: what is left of a pinch, and does nothing.
 */
type Mode = "none" | "wait" | "turn" | "pull" | "move" | "pinch" | "rest"

export type StagePicture = { id: string; width?: number | undefined; height?: number | undefined }

export type StageOptions = {
  root: HTMLElement
  /** Has an `<img data-id>` for each picture near the one that is shown. */
  stage: HTMLElement
  /** The picture on the page that this one comes from and goes back to. */
  thumbOf: (id: string) => HTMLImageElement | null | undefined
  onTurn: (id: string) => void
  onCloser: (closer: boolean) => void
  /** It has begun to leave, by a finger or a key. */
  onLeave: () => void
  /** It has left. */
  onGone: () => void
}

/**
 * The stage of the picture viewer: what fingers, a mouse and a trackpad do to it. It writes the pictures' styles
 * itself, once in a frame, and React draws nothing while something moves. Whatever moves can be taken hold of again.
 */
export class PictureStage {
  readonly #still = matchMedia("(prefers-reduced-motion: reduce)").matches
  /** A picture smaller than a phone fills it; on a wide screen it stays as large as it is. */
  readonly #grow = matchMedia("(pointer: coarse)").matches
  readonly #scale = new Track(1, 0.0005, this.#still)
  readonly #x = new Track(0, 0.2, this.#still)
  readonly #y = new Track(0, 0.2, this.#still)
  /** How far the row of pictures is to the side. */
  readonly #row = new Track(0, 0.2, this.#still)
  readonly #pull = new Track(0, 0.2, this.#still)
  /** 0 on the stage, 1 in its place on the page. */
  readonly #away = new Track(0, 0.001, this.#still)
  readonly #tracks = [this.#scale, this.#x, this.#y, this.#row, this.#pull, this.#away]

  #pictures: readonly StagePicture[] = []
  #images = new Map<string, HTMLImageElement>()
  #id: string
  /** The one that was shown before keeps its view until it is out of sight. */
  #before: { id: string; view: View } | undefined
  #room: Size & { middle: Point } = { width: 1, height: 1, middle: { x: 0, y: 0 } }
  #spot: Spot | undefined
  #hidden: HTMLElement | undefined
  #leaving = false
  #closer = false

  #pointers = new Map<number, Point>()
  #mode: Mode = "none"
  /** Where the fingers and the picture were when what they do now began. */
  #from = { point: { x: 0, y: 0 }, spread: 1, view: WHOLE, row: 0, pull: 0, time: 0 }
  /** A picture that is closer also turns the row, when the drag began at its edge. */
  #turns = false
  #caught = false
  readonly #meter = new Speedometer()
  #tap: { point: Point; timer: ReturnType<typeof setTimeout> } | undefined
  #wheel = { turned: 0, time: 0 }
  #pinched = 1

  #frame = 0
  #drawn = 0
  readonly #stop = new AbortController()

  constructor(
    id: string,
    private readonly options: StageOptions,
  ) {
    this.#id = id
    const { stage, root } = options
    const on = <E extends Event>(name: string, run: (event: E) => void) =>
      stage.addEventListener(name, run as (event: Event) => void, { signal: this.#stop.signal, passive: false })
    on("pointerdown", this.#onDown)
    on("pointermove", this.#onMove)
    on("pointerup", (event: PointerEvent) => this.#onUp(event, true))
    on("pointercancel", (event: PointerEvent) => this.#onUp(event, false))
    on("wheel", this.#onWheel)
    // A long press opens the browser's menu for the picture and takes the finger. A mouse keeps that menu.
    on("contextmenu", (event) => this.#pointers.size > 0 && this.#grow && event.preventDefault())
    // Safari on a Mac: two fingers on the trackpad. On a phone they are pointers.
    on<GestureEvent>("gesturestart", (event) => {
      event.preventDefault()
      this.#pinched = 1
    })
    on<GestureEvent>("gesturechange", (event) => {
      event.preventDefault()
      if (this.#pointers.size > 0) return
      this.#scaleBy(event.scale / this.#pinched, this.#pointOf(event))
      this.#pinched = event.scale
    })
    const observer = new ResizeObserver(() => this.#resize())
    observer.observe(stage)
    this.#stop.signal.addEventListener("abort", () => observer.disconnect())
    root.focus({ preventScroll: true })
  }

  dispose(): void {
    this.#stop.abort()
    cancelAnimationFrame(this.#frame)
    clearTimeout(this.#tap?.timer)
    this.#hide(undefined)
  }

  /** The pictures there are, once those near the one that is shown are in the stage. */
  update(pictures: readonly StagePicture[]): void {
    this.#pictures = pictures
    this.#images = new Map(
      [...this.options.stage.querySelectorAll<HTMLImageElement>("img[data-id]")].map((img) => [img.dataset.id!, img]),
    )
    this.#paint()
  }

  /** From its place on the page, when it is in sight. */
  open(): void {
    this.#leaving = false
    this.#measure()
    for (const track of [this.#x, this.#y, this.#row, this.#pull, this.#away]) track.set(0)
    this.#scale.set(1)
    this.#spot = this.#fitOf(this.#id) && this.#spotOf(this.#id)
    this.#hide(this.#id)
    if (this.#spot) {
      this.#away.set(1)
      this.#away.spring(0, PACE.fly)
    }
    this.#run()
  }

  /** Back to its place, or off the stage when that is out of sight. */
  leave(): void {
    if (this.#leaving) return
    this.#leaving = true
    this.#pointers.clear()
    this.#mode = "none"
    clearTimeout(this.#tap?.timer)
    for (const track of [this.#scale, this.#x, this.#y]) track.set(track.at)
    this.#row.spring(0, PACE.turn)
    this.#spot = this.#fitOf(this.#id) && this.#spotOf(this.#id)
    const pulled = this.#pull.at
    // On with the speed of the finger, for a little, or right off the stage.
    const off = (this.#room.height + (this.#fitOf(this.#id)?.height ?? 0)) / 2
    this.#pull.spring(this.#spot || pulled === 0 ? pulled + this.#pull.speed * 50 : Math.sign(pulled) * off, PACE.fly)
    this.#away.spring(1, PACE.fly)
    this.#run()
  }

  /** To the next picture or the one before. */
  turn(step: -1 | 1, how: "slide" | "at once" = "slide", speed = 0): void {
    const next = this.#beside(step)
    if (!next || this.#leaving) return
    const width = this.#room.width + GAP
    this.#before = { id: this.#id, view: this.#view }
    this.#id = next.id
    this.#show(WHOLE)
    this.#row.set(clamp(this.#row.at + step * width, -width, width))
    if (how === "slide") this.#row.spring(0, PACE.turn, speed)
    else this.#row.set(0)
    this.#hide(next.id)
    this.options.onTurn(next.id)
    this.#run()
  }

  /** In to `at`, or back to the whole picture. */
  zoom(at: Point = { x: 0, y: 0 }): void {
    const scales = this.#scales
    if (!scales || this.#leaving) return
    this.#go(this.#scale.at > 1.01 ? WHOLE : this.#restOf(scaledAt(this.#view, at, at, scales.double), at))
  }

  zoomBy(factor: number): void {
    if (this.#leaving) return
    const middle = { x: 0, y: 0 }
    const scale = clamp(this.#scale.at * factor, 1, this.#scales?.most ?? 1)
    this.#go(this.#restOf(scaledAt(this.#view, middle, middle, scale), middle))
  }

  // What there is

  get #index(): number {
    return this.#pictures.findIndex(({ id }) => id === this.#id)
  }

  #beside(step: number): StagePicture | undefined {
    const index = this.#index
    return index < 0 ? undefined : this.#pictures[index + step]
  }

  get #view(): View {
    return { scale: this.#scale.at, x: this.#x.at, y: this.#y.at }
  }

  #sizeOf(id: string): Size | undefined {
    const known = this.#pictures.find((picture) => picture.id === id)
    if (known?.width && known.height) return { width: known.width, height: known.height }
    const img = this.#images.get(id)
    return img && img.naturalWidth > 0 ? { width: img.naturalWidth, height: img.naturalHeight } : undefined
  }

  #fitOf(id: string): Size | undefined {
    const size = this.#sizeOf(id)
    return size && fitted(size, this.#room, this.#grow)
  }

  get #scales() {
    const size = this.#sizeOf(this.#id)
    return size && scalesOf(size, fitted(size, this.#room, this.#grow), this.#room)
  }

  #reach(scale = this.#scale.at): Point {
    const fit = this.#fitOf(this.#id)
    return fit ? reachOf(fit, this.#room, scale) : { x: 0, y: 0 }
  }

  #restOf(view: View, at: Point): View {
    const fit = this.#fitOf(this.#id)
    return fit ? restOf(view, at, fit, this.#room, this.#scales?.most ?? 1) : WHOLE
  }

  #pointOf({ clientX, clientY }: { clientX: number; clientY: number }): Point {
    return { x: clientX - this.#room.middle.x, y: clientY - this.#room.middle.y }
  }

  #measure(): void {
    const box = this.options.stage.getBoundingClientRect()
    this.#room = {
      width: Math.max(1, box.width),
      height: Math.max(1, box.height),
      middle: { x: box.left + box.width / 2, y: box.top + box.height / 2 },
    }
  }

  /** The phone was turned, or the window has another size: the whole picture again. */
  #resize(): void {
    const { width, height } = this.#room
    this.#measure()
    if (this.#leaving || (width === this.#room.width && height === this.#room.height)) return
    this.#pointers.clear()
    this.#mode = "none"
    this.#show(WHOLE)
    this.#row.set(0)
    this.#pull.set(0)
    this.#run()
  }

  #spotOf(id: string): Spot | undefined {
    const thumb = this.options.thumbOf(id)
    const box = thumb?.getBoundingClientRect()
    if (!thumb || !box || box.width === 0 || box.height === 0) return undefined
    if (box.bottom <= 0 || box.right <= 0 || box.top >= innerHeight || box.left >= innerWidth) return undefined
    const { x, y } = this.#pointOf({ clientX: box.left + box.width / 2, clientY: box.top + box.height / 2 })
    const { objectFit, objectPosition } = getComputedStyle(thumb)
    const [left = 0.5, top = 0.5] = objectPosition.split(" ").map((one) => Number.parseFloat(one) / 100)
    const spot = { x, y, width: box.width, height: box.height, radius: cornerOf(thumb, box), part: { x: left, y: top } }
    const { naturalWidth, naturalHeight } = thumb
    if (objectFit !== "contain" || naturalWidth === 0 || naturalHeight === 0) return spot
    // All of it is seen, with a border of nothing where its place has another shape.
    const scale = Math.min(box.width / naturalWidth, box.height / naturalHeight)
    return { ...spot, width: naturalWidth * scale, height: naturalHeight * scale }
  }

  /** What is on the stage is not on the page as well. */
  #hide(id: string | undefined): void {
    this.#hidden?.style.removeProperty("visibility")
    this.#hidden = (id !== undefined && this.options.thumbOf(id)) || undefined
    this.#hidden?.style.setProperty("visibility", "hidden")
  }

  // Fingers

  readonly #onDown = (event: PointerEvent): void => {
    if (event.button !== 0 || this.#leaving || this.#away.at > 0.05 || this.#pointers.size >= 2) return
    this.options.stage.setPointerCapture(event.pointerId)
    this.#pointers.set(event.pointerId, this.#pointOf(event))
    if (this.#pointers.size === 1) {
      // What this finger does decides what the tap before it was.
      clearTimeout(this.#tap?.timer)
      // A tap that stops something is no more than that. The very end of a glide nobody sees.
      this.#caught =
        this.#scale.moving ||
        [this.#x, this.#y, this.#row, this.#pull].some(({ moving, speed }) => moving && Math.abs(speed) > SEEN)
      for (const track of this.#tracks) if (track !== this.#away) track.set(track.at)
      this.#begin("wait", event.timeStamp)
    } else if (this.#mode !== "turn" && this.#mode !== "pull") {
      this.#forgetTap()
      this.#row.spring(0, PACE.turn)
      this.#pull.spring(0, PACE.zoom)
      this.#begin("pinch", event.timeStamp)
    }
    this.#run()
  }

  /** From here on the fingers do this, from where they and the picture are now. */
  #begin(mode: Mode, time: number): void {
    this.#mode = mode
    const [one = { x: 0, y: 0 }, two = one] = this.#pointers.values()
    const reach = this.#reach()
    const { width, height } = this.#room
    const inside = { x: clamp(this.#x.at, -reach.x, reach.x), y: clamp(this.#y.at, -reach.y, reach.y) }
    const row = this.#row.at
    this.#from = {
      point: { x: (one.x + two.x) / 2, y: (one.y + two.y) / 2 },
      spread: Math.max(1, Math.hypot(one.x - two.x, one.y - two.y)),
      view:
        mode === "pinch"
          ? this.#view
          : {
              scale: this.#scale.at,
              x: inside.x + ungive(this.#x.at - inside.x, width),
              y: inside.y + ungive(this.#y.at - inside.y, height),
            },
      row: row === 0 || this.#beside(row < 0 ? 1 : -1) ? row : ungive(row, width),
      pull: this.#pull.at,
      time,
    }
    this.#meter.reset()
    this.#meter.add(this.#from.point, time)
  }

  readonly #onMove = (event: PointerEvent): void => {
    if (!this.#pointers.has(event.pointerId)) return
    this.#pointers.set(event.pointerId, this.#pointOf(event))
    const [one = { x: 0, y: 0 }, two = one] = this.#pointers.values()
    if (this.#mode === "pinch") {
      const middle = { x: (one.x + two.x) / 2, y: (one.y + two.y) / 2 }
      const by = Math.hypot(one.x - two.x, one.y - two.y) / this.#from.spread
      const most = this.#scales?.most ?? 1
      const scale = giveScale(ungiveScale(this.#from.view.scale, most) * by, most)
      this.#show(scaledAt(this.#from.view, this.#from.point, middle, scale))
      return this.#run()
    }
    const { point } = this.#from
    const by = { x: one.x - point.x, y: one.y - point.y }
    if (this.#mode === "wait") {
      const slop = event.pointerType === "mouse" ? SLOP.mouse : SLOP.touch
      if (Math.hypot(by.x, by.y) < slop) return
      this.#forgetTap()
      this.#begin(this.#dragOf(by), event.timeStamp)
      return
    }
    this.#meter.add(one, event.timeStamp)
    if (this.#mode === "pull") this.#pull.set(this.#from.pull + by.y)
    else if (this.#mode === "turn") this.#moveRow(this.#from.row + by.x)
    else if (this.#mode === "move") this.#moveView(by)
    else return
    this.#run()
  }

  #dragOf(by: Point): Mode {
    const sideways = Math.abs(by.x) > Math.abs(by.y)
    if (this.#scale.at > 1.01) {
      // As in iOS: from inside the picture a drag ends at its edge, from the edge it goes on to the next one.
      const reach = this.#reach().x
      this.#turns = sideways && (by.x < 0 ? this.#x.at <= 1 - reach : this.#x.at >= reach - 1)
      if (!this.#turns) this.#row.spring(0, PACE.turn)
      return "move"
    }
    // One that is caught on its way goes on that way.
    if (this.#pull.at !== 0) return "pull"
    return sideways || Math.abs(this.#row.at) > SLOP.touch ? "turn" : "pull"
  }

  #moveRow(to: number): void {
    this.#row.set(to === 0 || this.#beside(to < 0 ? 1 : -1) ? to : give(to, this.#room.width))
  }

  #moveView(by: Point): void {
    const { view, row } = this.#from
    const reach = this.#reach()
    const moved = (to: number, end: number, room: number) => {
      const inside = clamp(to, -end, end)
      // Where all of it is in sight there is nowhere to go.
      return end === 0 ? 0 : inside + give(to - inside, room)
    }
    this.#y.set(moved(view.y + by.y, reach.y, this.#room.height))
    if (!this.#turns) return this.#x.set(moved(view.x + by.x, reach.x, this.#room.width))
    const to = view.x + row + by.x
    const inside = clamp(to, -reach.x, reach.x)
    this.#x.set(inside)
    this.#moveRow(to - inside)
  }

  #onUp(event: PointerEvent, lifted: boolean): void {
    const point = this.#pointers.get(event.pointerId)
    if (!point) return
    const mode = this.#mode
    const middle = this.#from.point
    this.#pointers.delete(event.pointerId)
    if (mode === "pinch") {
      const most = this.#scales?.most ?? 1
      const scale = this.#scale.at
      if (this.#pointers.size > 0 && scale > 1.01 && scale <= most) {
        // The finger that is left moves the picture on.
        this.#turns = false
        this.#begin("move", event.timeStamp)
      } else {
        this.#go(this.#restOf(this.#view, middle))
        this.#mode = this.#pointers.size > 0 ? "rest" : "none"
      }
      return
    }
    if (this.#pointers.size > 0) return
    this.#mode = "none"
    const speed = lifted ? this.#meter.at(event.timeStamp) : { x: 0, y: 0 }
    if (mode === "wait") {
      const tapped = lifted && !this.#caught && event.timeStamp - this.#from.time < TAP_MS
      this.#settle({ x: 0, y: 0 })
      if (tapped) this.#onTap(point, event.pointerType === "mouse")
      else this.#forgetTap()
    } else if (mode === "pull" && leaves(this.#pull.at, speed.y, this.#room.height) && lifted) {
      this.#pull.speed = speed.y
      this.#close()
    } else if (mode !== "rest") this.#settle(speed)
  }

  /** What the fingers let go of comes to rest: this picture, or the one beside it. */
  #settle(speed: Point): void {
    const step = turnOf(this.#row.at, speed.x, this.#room.width)
    if (step !== 0 && this.#beside(step)) return this.turn(step, "slide", speed.x)
    const reach = this.#reach()
    const turning = this.#row.at !== 0
    this.#row.spring(0, PACE.turn, turning ? speed.x : 0)
    this.#pull.spring(0, PACE.zoom, this.#pull.at === 0 ? 0 : speed.y)
    const { scale } = this.#restOf(this.#view, { x: 0, y: 0 })
    if (scale !== this.#scale.at) this.#go(this.#restOf(this.#view, { x: 0, y: 0 }))
    else {
      this.#x.fling(turning || reach.x === 0 ? 0 : speed.x, -reach.x, reach.x)
      this.#y.fling(reach.y === 0 ? 0 : speed.y, -reach.y, reach.y)
    }
    this.#run()
  }

  #onTap(point: Point, mouse: boolean): void {
    const first = this.#tap?.point
    this.#forgetTap()
    if (first && Math.hypot(point.x - first.x, point.y - first.y) < DOUBLE_PX) return this.zoom(point)
    if (mouse) {
      if (!this.#isOn(point)) return this.#close()
    } else if (this.#scale.at <= 1.01) {
      const side = Math.min(SIDE_PX, this.#room.width / 8)
      const step = point.x < side - this.#room.width / 2 ? -1 : point.x > this.#room.width / 2 - side ? 1 : 0
      if (step !== 0 && this.#beside(step)) return this.turn(step, "at once")
    }
    const timer = setTimeout(() => {
      this.#tap = undefined
      if (!mouse) this.#close()
    }, DOUBLE_MS)
    this.#tap = { point, timer }
  }

  #forgetTap(): void {
    clearTimeout(this.#tap?.timer)
    this.#tap = undefined
  }

  #isOn({ x, y }: Point): boolean {
    const fit = this.#fitOf(this.#id)
    if (!fit) return false
    const { scale } = this.#view
    return Math.abs(x - this.#x.at) <= (fit.width * scale) / 2 && Math.abs(y - this.#y.at) <= (fit.height * scale) / 2
  }

  #close(): void {
    this.leave()
    this.options.onLeave()
  }

  // A mouse's wheel and a trackpad

  readonly #onWheel = (event: WheelEvent): void => {
    event.preventDefault()
    if (this.#leaving || this.#pointers.size > 0) return
    const line = event.deltaMode === 1 ? 16 : 1
    const by = { x: event.deltaX * line, y: event.deltaY * line }
    // Browsers tell of two fingers on a trackpad as of a wheel with Ctrl.
    if (event.ctrlKey || event.metaKey)
      return this.#scaleBy(Math.exp(-clamp(by.y, -30, 30) * 0.01), this.#pointOf(event))
    if (this.#scale.at > 1.01) {
      const reach = this.#reach()
      this.#x.set(clamp(this.#x.at - by.x, -reach.x, reach.x))
      this.#y.set(clamp(this.#y.at - by.y, -reach.y, reach.y))
      return this.#run()
    }
    // One swipe, one picture: what still comes of it after that is left out.
    const goesOn = event.timeStamp - this.#wheel.time < WHEEL_REST_MS
    const turned = goesOn ? this.#wheel.turned : 0
    this.#wheel = { turned, time: event.timeStamp }
    if (turned !== 0 || Math.abs(by.x) < 8 || Math.abs(by.x) < Math.abs(by.y)) return
    this.#wheel.turned = Math.sign(by.x)
    this.turn(by.x > 0 ? 1 : -1)
  }

  #scaleBy(factor: number, at: Point): void {
    if (this.#leaving || !this.#scales) return
    this.#show(this.#restOf(scaledAt(this.#view, at, at, this.#scale.at * factor), at))
    this.#run()
  }

  // Frames

  #show({ scale, x, y }: View): void {
    this.#scale.set(scale)
    this.#x.set(x)
    this.#y.set(y)
  }

  /** All three at one pace and from standing still, so that what is under the finger stays there. */
  #go({ scale, x, y }: View): void {
    this.#scale.spring(scale, PACE.zoom, 0)
    this.#x.spring(x, PACE.zoom, 0)
    this.#y.spring(y, PACE.zoom, 0)
    this.#run()
  }

  #run(): void {
    if (this.#frame !== 0) return
    this.#drawn = performance.now()
    this.options.root.dataset.moving = ""
    this.#frame = requestAnimationFrame(this.#tick)
  }

  readonly #tick = (now: number): void => {
    // After a while in the background it goes on, and does not jump.
    const ms = clamp(now - this.#drawn, 0, 64)
    this.#drawn = Math.max(now, this.#drawn)
    for (const track of this.#tracks) track.step(ms)
    if (this.#row.at === 0) this.#before = undefined
    this.#paint()
    if (this.#tracks.some(({ moving }) => moving) || this.#pointers.size > 0) {
      this.#frame = requestAnimationFrame(this.#tick)
      return
    }
    this.#frame = 0
    // Only now is a picture that is closer drawn as sharp as it is.
    delete this.options.root.dataset.moving
    if (!this.#leaving) return
    this.#hide(undefined)
    this.options.onGone()
  }

  #paint(): void {
    const { root } = this.options
    const away = this.#away.at
    const pull = this.#pull.at
    const pulled = Math.abs(pull)
    root.style.setProperty("--picture-ground", String((1 - Math.min(1, pulled / GROUND_PX)) * (1 - away)))
    root.style.setProperty("--picture-bars", String((1 - Math.min(1, pulled / BARS_PX)) * (1 - away)))
    const index = this.#index
    const width = this.#room.width + GAP
    this.#pictures.forEach(({ id }, i) => {
      const img = this.#images.get(id)
      if (!img) return
      const fit = this.#fitOf(id)
      img.style.visibility = fit ? "visible" : "hidden"
      if (!fit) return
      img.style.width = `${fit.width}px`
      img.style.height = `${fit.height}px`
      if (id === this.#id) return this.#paintShown(img, fit)
      const view = id === this.#before?.id ? this.#before.view : WHOLE
      const x = (i - index) * width + this.#row.at + view.x
      img.style.transform = `translate3d(${x}px, ${view.y}px, 0) scale(${view.scale})`
      img.style.clipPath = ""
      img.style.opacity = ""
    })
    const closer = this.#scale.at > 1.01
    if (closer === this.#closer) return
    this.#closer = closer
    this.options.onCloser(closer)
  }

  /** The one that is shown, between the stage and its place on the page, which may show only a part of it. */
  #paintShown(img: HTMLElement, fit: Size): void {
    const away = this.#away.at
    const spot = this.#spot
    let { scale, x, y } = this.#view
    x += this.#row.at
    y += this.#pull.at
    img.style.clipPath = ""
    img.style.opacity = ""
    if (away > 0 && spot) {
      const there = Math.max(spot.width / fit.width, spot.height / fit.height)
      const cut = { x: fit.width - spot.width / there, y: fit.height - spot.height / there }
      const [left, top] = [cut.x * spot.part.x, cut.y * spot.part.y]
      const sides = [top, cut.x - left, cut.y - top, left].map((side) => `${side * away}px`)
      img.style.clipPath = `inset(${sides.join(" ")} round ${(spot.radius / there) * away}px)`
      scale = mix(scale, there, away)
      x = mix(x, spot.x - (left - cut.x / 2) * there, away)
      y = mix(y, spot.y - (top - cut.y / 2) * there, away)
    } else if (away > 0 && this.#pull.at === 0) {
      scale *= 1 - away * 0.1
      img.style.opacity = String(1 - away)
    }
    img.style.transform = `translate3d(${x}px, ${y}px, 0) scale(${scale})`
  }
}

/** The corners a picture has on the page: its own, or those of what is just as large around it and cuts it. */
function cornerOf(thumb: Element, { width, height }: Size): number {
  let radius = 0
  for (let around: Element | null = thumb; around; around = around.parentElement) {
    const box = around.getBoundingClientRect()
    if (box.width > width + BORDERS || box.height > height + BORDERS) break
    radius = Math.max(radius, Number.parseFloat(getComputedStyle(around).borderTopLeftRadius) || 0)
  }
  return radius
}

/** Safari's own. */
type GestureEvent = UIEvent & { scale: number; clientX: number; clientY: number }
