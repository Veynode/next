import { type RefObject, useEffect, useEffectEvent, useRef, useState } from "react"

import { glide } from "./glide"
import { reachOf, trackpad } from "./trackpad"
import { codeOf, type Input, KEYS, type Place } from "./wire"

/** So many px of a wheel are one notch. */
const NOTCH_PX = 100
/** The same for fingers, which hold what they scroll: a notch moves that by one line, which is so high on the page. */
const LINE_PX = 8
/** A finger on a button of the trackpad moves the pointer when it has gone so far. */
const STILL_PX = 6
/** Some soft keyboards tell nothing of a delete in an empty field. */
const FILLED = "  "

const pressed: Record<number, number> = { 0: 1, 1: 2, 2: 3 }
const between = (value: number) => Math.max(0, Math.min(1, value))

/** Where the picture is in the canvas's box, which it does not fill. */
function pictureIn(canvas: HTMLCanvasElement) {
  const box = canvas.getBoundingClientRect()
  const scale = Math.min(box.width / canvas.width, box.height / canvas.height)
  const [width, height] = [canvas.width * scale, canvas.height * scale]
  return { left: box.left + (box.width - width) / 2, top: box.top + (box.height - height) / 2, width, height }
}

/**
 * The person's mouse, fingers and keys on the picture of a screen. A mouse points where it is. Fingers use the picture
 * as a trackpad, and `pad` where there is one, or with `direct` as it is: a tap clicks there, one finger scrolls, and one that stays is the other
 * button. Then `onPan` tells how two fingers move the picture. `onPoint`: where the pointer is now. `onDrag`: a finger holds the button, or lets it go. What it
 * returns is for what is on the page: `hold` keeps a key down until the next key or click, which it is for, `press`
 * presses some together, and `roll` scrolls by px, as a finger does.
 */
export function useHands({
  canvas,
  pad,
  field,
  active,
  direct,
  send,
  onPoint,
  onPan,
  onZoom,
  onDrag,
}: {
  canvas: RefObject<HTMLCanvasElement | null>
  pad: HTMLElement | null
  field: RefObject<HTMLTextAreaElement | null>
  active: boolean
  direct: boolean
  send: (input: Input) => void
  onPoint: (at: Place) => void
  onPan: (x: number, y: number) => void
  onZoom: (by: number) => void
  onDrag: (drags: boolean) => void
}): {
  held: readonly string[]
  hold: (code: string) => void
  press: (codes: readonly string[]) => void
  roll: (x: number, y: number) => void
} {
  const at = useRef<Place>({ x: 0.5, y: 0.5 })
  /** What was scrolled and is not a notch yet. */
  const rest = useRef({ x: 0, y: 0 })
  const capsLock = useRef(false)
  const [held, setHeld] = useState<readonly string[]>([])
  /** The same, for what comes before the page is drawn again. */
  const holding = useRef<readonly string[]>([])
  const keep = (codes: readonly string[]) => {
    holding.current = codes
    setHeld(codes)
  }
  const key = (code: string, down: boolean) => send({ type: "key", down, key: KEYS[code]! })
  const letGo = () => {
    if (holding.current.length === 0) return
    for (const code of holding.current) key(code, false)
    keep([])
  }
  const press = (codes: readonly string[]) => {
    for (const code of codes) key(code, true)
    for (const code of codes.toReversed()) key(code, false)
    letGo()
  }
  const hold = (code: string) => {
    const isHeld = holding.current.includes(code)
    key(code, !isHeld)
    keep(isHeld ? holding.current.filter((one) => one !== code) : [...holding.current, code])
  }
  const type = (text: string) => {
    // As a key and not as a character: only a key goes together with the ones that are held.
    const code = holding.current.length > 0 ? codeOf(text) : undefined
    if (code) return press([code])
    letGo()
    for (const character of text) send({ type: "text", character: character.codePointAt(0)! })
  }
  const release = () => {
    send({ type: "release" })
    if (holding.current.length > 0) keep([])
  }
  const scrollBy = (x: number, y: number, notch: number) => {
    for (const [axis, by] of [["x", x] as const, ["y", y] as const]) {
      rest.current[axis] += by / notch
      const notches = Math.trunc(rest.current[axis])
      rest.current[axis] -= notches
      if (notches) send({ type: "wheel", sideways: axis === "x", notches, at: at.current })
    }
  }
  const roll = (x: number, y: number) => scrollBy(x, y, LINE_PX)

  const tell = useEffectEvent(send)
  const tellKey = useEffectEvent((code: string) => press([code]))
  const scroll = useEffectEvent(scrollBy)
  const tellText = useEffectEvent(type)
  const used = useEffectEvent(letGo)
  const releaseAll = useEffectEvent(release)
  const zoom = useEffectEvent(onZoom)
  const pan = useEffectEvent(onPan)
  const drag = useEffectEvent(onDrag)
  const point = useEffectEvent((place: Place) => {
    at.current = { x: between(place.x), y: between(place.y) }
    onPoint(at.current)
  })

  useEffect(() => {
    const el = canvas.current
    if (!el || !active) return
    point(at.current)

    const follow = (e: PointerEvent) => {
      const picture = pictureIn(el)
      point({ x: (e.clientX - picture.left) / picture.width, y: (e.clientY - picture.top) / picture.height })
    }
    const button = (down: boolean, button: number) => {
      tell({ type: "button", down, button, at: at.current })
      if (!down) used()
    }
    const click = (which: number) => {
      button(true, which)
      button(false, which)
    }
    let stays = false
    /** The finger that came down stopped what still scrolled. That is all it does. */
    let stopped = false
    const rolls = glide((x, y) => scroll(x, y, LINE_PX))
    const movePointer = (x: number, y: number, reach: number) => {
      const picture = pictureIn(el)
      point({ x: at.current.x + (x * reach) / picture.width, y: at.current.y + (y * reach) / picture.height })
      tell({ type: "move", at: at.current })
    }
    /**
     * When the finger moved, now and before, as the browser says it: moves that waited while a picture was drawn come
     * all at once, and would count as fast ones.
     */
    let movesAt = 0
    let movedAt = 0
    const onWindow = {
      // Until the finger that opened a menu has left, it chooses nothing there.
      move: (x: number, y: number) => void (stays || rolls.by(-x, -y)),
      scroll: (x: number, y: number) => pan(-x, -y),
      zoom,
      click: (which: number) => void (stopped || click(which)),
      hold: (down: boolean) => {
        stays = down
        if (down) click(3)
      },
    }
    const onTrackpad = {
      move: (x: number, y: number) => {
        movePointer(x, y, reachOf(Math.hypot(x, y), movesAt - movedAt))
        movedAt = movesAt
      },
      scroll: rolls.by,
      zoom,
      click,
      hold: (down: boolean) => {
        button(down, 1)
        drag(down)
      },
    }
    const fingers = trackpad(direct ? onWindow : onTrackpad, direct ? "stays" : "again")
    /** Fingers on the buttons of the trackpad, which hold them while another one moves, or they do. */
    const onButtons = new Map<number, { zone: HTMLElement; which: number; x: number; y: number; moves: boolean }>()
    const leaveButton = (id: number) => {
      const held = onButtons.get(id)
      if (!held) return false
      onButtons.delete(id)
      delete held.zone.dataset.held
      button(false, held.which)
      if (held.which === 1) drag(false)
      return true
    }
    /** All that points at the trackpad is a finger. */
    const isFinger = (e: PointerEvent) => e.pointerType === "touch" || e.currentTarget === pad
    /** Those that are down, with the surface each is on. */
    const there = new Map<number, { surface: HTMLElement; type: string }>()
    /** Its end may be told more than once: see `surfaces` below. */
    const leave = (id: number, lost: boolean) => {
      if (!there.delete(id) || leaveButton(id)) return
      fingers.up(id, lost)
      rolls.leave()
    }
    const down = (e: PointerEvent) => {
      if (!(e.currentTarget instanceof HTMLElement) || !(e.target instanceof Element)) return
      e.currentTarget.setPointerCapture(e.pointerId)
      if (isFinger(e)) {
        // It is the only one of its kind, so nobody has told that those before it have left.
        if (e.isPrimary) for (const [id, { type }] of there) if (type === e.pointerType) leave(id, true)
        there.set(e.pointerId, { surface: e.currentTarget, type: e.pointerType })
        stopped = rolls.stop()
        movedAt = e.timeStamp
        const zone = e.target.closest<HTMLElement>("[data-button]")
        if (zone) {
          const which = Number(zone.dataset.button)
          onButtons.set(e.pointerId, { zone, which, x: e.clientX, y: e.clientY, moves: false })
          zone.dataset.held = ""
          button(true, which)
          if (which === 1) drag(true)
          return
        }
        if (direct && e.isPrimary) follow(e)
        return fingers.down(e.pointerId, { x: e.clientX, y: e.clientY })
      }
      // The field keeps the focus.
      e.preventDefault()
      field.current?.focus({ preventScroll: true })
      follow(e)
      button(true, pressed[e.button] ?? 1)
    }
    const move = (e: PointerEvent) => {
      movesAt = e.timeStamp
      const held = onButtons.get(e.pointerId)
      if (held) {
        const [x, y] = [e.clientX - held.x, e.clientY - held.y]
        if (!held.moves && Math.hypot(x, y) < STILL_PX) return
        Object.assign(held, { x: e.clientX, y: e.clientY, moves: true })
        return onTrackpad.move(x, y)
      }
      if (isFinger(e)) return fingers.move(e.pointerId, { x: e.clientX, y: e.clientY })
      follow(e)
      tell({ type: "move", at: at.current })
    }
    const up = (e: PointerEvent) => {
      if (isFinger(e)) return
      follow(e)
      button(false, pressed[e.button] ?? 1)
    }
    const wheel = (e: WheelEvent) => {
      e.preventDefault()
      const unit = e.deltaMode === WheelEvent.DOM_DELTA_PIXEL ? 1 : NOTCH_PX
      scroll(e.deltaX * unit, e.deltaY * unit, NOTCH_PX)
    }
    const menu = (e: Event) => e.preventDefault()
    // A phone does not always tell the surface that a finger has left. Whoever hears of it first ends it.
    const ended = (e: PointerEvent) => leave(e.pointerId, e.type === "pointercancel")
    const released = (e: PointerEvent) => void (e.target === e.currentTarget && leave(e.pointerId, true))
    const touchEnded = (e: TouchEvent) => {
      const surface = e.currentTarget as HTMLElement
      if ([...e.touches].some(({ target }) => surface.contains(target as Node))) return
      for (const [id, one] of there)
        if (one.surface === surface && one.type === "touch") leave(id, e.type === "touchcancel")
    }
    document.addEventListener("pointerup", ended, true)
    document.addEventListener("pointercancel", ended, true)
    const surfaces = pad ? [el, pad] : [el]
    for (const surface of surfaces) {
      surface.addEventListener("pointerdown", down)
      surface.addEventListener("pointermove", move)
      surface.addEventListener("pointerup", up)
      surface.addEventListener("pointercancel", up)
      surface.addEventListener("lostpointercapture", released)
      surface.addEventListener("touchend", touchEnded)
      surface.addEventListener("touchcancel", touchEnded)
      surface.addEventListener("contextmenu", menu)
    }
    el.addEventListener("wheel", wheel, { passive: false })
    return () => {
      rolls.stop()
      fingers.end()
      for (const id of [...onButtons.keys()]) leaveButton(id)
      document.removeEventListener("pointerup", ended, true)
      document.removeEventListener("pointercancel", ended, true)
      for (const surface of surfaces) {
        surface.removeEventListener("pointerdown", down)
        surface.removeEventListener("pointermove", move)
        surface.removeEventListener("pointerup", up)
        surface.removeEventListener("pointercancel", up)
        surface.removeEventListener("lostpointercapture", released)
        surface.removeEventListener("touchend", touchEnded)
        surface.removeEventListener("touchcancel", touchEnded)
        surface.removeEventListener("contextmenu", menu)
      }
      el.removeEventListener("wheel", wheel)
    }
  }, [active, direct, canvas, pad, field])

  useEffect(() => {
    const el = field.current
    if (!el || !active) return
    const fill = () => {
      el.value = FILLED
      el.setSelectionRange(1, 1)
    }
    const key = (e: KeyboardEvent) => {
      // The keys of an input method make a word, which comes when it is done.
      if (e.isComposing || e.keyCode === 229) return
      // A Mac says "down" when Caps Lock goes on and "up" when it goes off, so what counts is the state.
      const locked = e.getModifierState("CapsLock")
      if (locked !== capsLock.current) tellKey("CapsLock")
      capsLock.current = locked
      const known = KEYS[e.code]
      if (known === undefined) return
      e.preventDefault()
      e.stopPropagation()
      if (e.code === "CapsLock") return
      const down = e.type === "keydown"
      tell({ type: "key", down, key: known })
      // A Mac does not say when a key is let go while Command is held.
      if (!down && e.key === "Meta") releaseAll()
      else if (!down) used()
    }
    const input = (e: InputEvent) => {
      if (e.isComposing) return
      e.preventDefault()
      if (e.inputType === "deleteContentBackward") tellKey("Backspace")
      else if (e.inputType === "deleteContentForward") tellKey("Delete")
      else if (e.inputType === "insertLineBreak" || e.inputType === "insertParagraph") tellKey("Enter")
      else tellText(e.data ?? e.dataTransfer?.getData("text/plain") ?? "")
    }
    const composed = (e: CompositionEvent) => {
      tellText(e.data)
      fill()
    }
    const blur = () => releaseAll()
    fill()
    el.addEventListener("keydown", key)
    el.addEventListener("keyup", key)
    el.addEventListener("beforeinput", input)
    el.addEventListener("compositionend", composed)
    el.addEventListener("blur", blur)
    return () => {
      el.removeEventListener("keydown", key)
      el.removeEventListener("keyup", key)
      el.removeEventListener("beforeinput", input)
      el.removeEventListener("compositionend", composed)
      el.removeEventListener("blur", blur)
      releaseAll()
    }
  }, [active, field])
  return { held, hold, press, roll }
}
