import type { DesktopSystem } from "@veynode/protocol"
import { type RefObject, useEffect, useEffectEvent, useRef, useState } from "react"

import { fingerEnds } from "../../shell/finger-ends"
import { glide } from "../../shell/pad/glide"
import { reachOf, trackpad, type Way } from "../../shell/pad/trackpad"
import { isMac } from "../../shell/shortcuts"
import { fillField, softKeyOf } from "../../shell/soft-keyboard"
import { isModifier, LostKeys, Modifiers } from "./lost-keys"
import { codeOf, type Input, KEYS, keyThere, LINE_PX, MOST_NOTCHES, notchesOf, type Place, tellsOf } from "./wire"

/** A finger on a button of the trackpad moves the pointer when it has gone so far. */
const STILL_PX = 6
/** A tap so soon after one on the picture, and so near, is a double click: at the same place, however the finger shook. */
const TWICE_MS = 500
const TWICE_PX = 40

/** A key that is held repeats so often, as on a keyboard. */
const REPEAT_MS = 80

const pressed: Record<number, number> = { 0: 1, 1: 2, 2: 3 }
/**
 * What a Mac does when three fingers go there on its own trackpad, as the arrow that does it with Control: all windows,
 * those of the app, and the space on the other side, which they pull in.
 */
const SWIPES: Record<Way, string> = { up: "ArrowUp", down: "ArrowDown", left: "ArrowRight", right: "ArrowLeft" }
const between = (value: number) => Math.max(0, Math.min(1, value))

/** Where the picture is in the canvas's box, which it does not fill. */
function pictureIn(canvas: HTMLCanvasElement) {
  const box = canvas.getBoundingClientRect()
  const scale = Math.min(box.width / canvas.width, box.height / canvas.height)
  const [width, height] = [canvas.width * scale, canvas.height * scale]
  return { left: box.left + (box.width - width) / 2, top: box.top + (box.height - height) / 2, width, height }
}

/** Of the pictures: `opening` is before the first one, and `paused` before the first one after an end that nobody wanted. */
export type Stream = "opening" | "live" | "paused"

/**
 * The person's mouse, fingers and keys on the picture of a screen. A mouse points where it is. Fingers use the picture
 * as a trackpad, and `pad` where there is one: then a tap on the picture clicks where the finger is. On a Mac three of
 * them do what they do on its own, and do not drag. `onPoint`: where the pointer is now. `onDrag`: a finger holds the
 * button, or lets it go. `onLeave`: the keys are to be this page's again. What it returns is for what
 * is on the page: `hold` keeps a key down until the next key or click, which it is for, `press` presses some together,
 * `keepDown` has them down until what it returns is called, as a finger on a real key does, and `roll` scrolls by px, as a finger does. `stream`: only a live one tells the computer.
 */
export function useHands({
  canvas,
  pad,
  field,
  active,
  stream,
  system,
  send,
  onPoint,
  onZoom,
  onDrag,
  onLeave,
}: {
  canvas: RefObject<HTMLCanvasElement | null>
  pad: HTMLElement | null
  field: RefObject<HTMLTextAreaElement | null>
  active: boolean
  stream: Stream
  system: DesktopSystem
  send: (input: Input) => void
  onPoint: (at: Place) => void
  onZoom: (by: number) => void
  onDrag: (drags: boolean) => void
  onLeave: () => void
}): {
  held: readonly string[]
  hold: (code: string) => void
  press: (codes: readonly string[]) => void
  keepDown: (codes: readonly string[]) => () => void
  roll: (x: number, y: number) => void
} {
  const at = useRef<Place>({ x: 0.5, y: 0.5 })
  /** What was scrolled and is not a notch yet. */
  const rest = useRef({ x: 0, y: 0 })
  const capsLock = useRef(false)
  const live = stream === "live"
  const [lost] = useState(() => new LostKeys())
  const [modifiers] = useState(() => new Modifiers())
  const [held, setHeld] = useState<readonly string[]>([])
  /** The same, for what comes before the page is drawn again. */
  const holding = useRef<readonly string[]>([])
  const keep = (codes: readonly string[]) => {
    holding.current = codes
    setHeld(codes)
  }
  /** Under a finger, each with what repeats it. */
  const [under, setUnder] = useState<readonly (readonly string[])[]>([])
  const fingersOn = useRef(new Map<readonly string[], ReturnType<typeof setInterval> | undefined>())
  const showUnder = () => setUnder([...fingersOn.current.keys()])
  const key = (code: string, down: boolean) => send({ type: "key", down, key: KEYS[code]! })
  const letGo = () => {
    if (holding.current.length === 0) return
    for (const code of holding.current) key(code, false)
    keep([])
  }
  const strike = (codes: readonly string[]) => {
    for (const code of codes) key(code, true)
    for (const code of codes.toReversed()) key(code, false)
    letGo()
  }
  const press = (codes: readonly string[]) => {
    if (lost.counts(live)) strike(codes)
  }
  const hold = (code: string) => {
    if (!lost.counts(live)) return
    const isHeld = holding.current.includes(code)
    key(code, !isHeld)
    keep(isHeld ? holding.current.filter((one) => one !== code) : [...holding.current, code])
  }
  const keepDown = (codes: readonly string[]) => {
    const last = codes.at(-1)
    if (last === undefined || !lost.counts(live)) return () => {}
    // From now on they are the finger's.
    keep(holding.current.filter((code) => !codes.includes(code)))
    for (const code of codes) key(code, true)
    const own = [...codes]
    const again = () => {
      for (const down of tellsOf({ repeat: true, metaKey: false }, false, system)) key(last, down)
    }
    fingersOn.current.set(own, isModifier(last) ? undefined : setInterval(again, REPEAT_MS))
    showUnder()
    return () => {
      // The computer may have let go of all by then.
      if (!fingersOn.current.has(own)) return
      clearInterval(fingersOn.current.get(own))
      fingersOn.current.delete(own)
      showUnder()
      for (const code of own.toReversed()) key(code, false)
      if (!isModifier(last)) letGo()
    }
  }
  const type = (text: string) => {
    if (!lost.counts(live)) return
    // As a key and not as a character: only a key goes together with the ones that are held.
    const isHeld = holding.current.length > 0 || [...fingersOn.current.keys()].flat().some(isModifier)
    const code = isHeld ? codeOf(text) : undefined
    if (code) return press([code])
    letGo()
    for (const character of text) send({ type: "text", character: character.codePointAt(0)! })
  }
  const release = () => {
    send({ type: "release" })
    modifiers.released()
    if (holding.current.length > 0) keep([])
    if (fingersOn.current.size === 0) return
    for (const timer of fingersOn.current.values()) clearInterval(timer)
    fingersOn.current.clear()
    showUnder()
  }
  const scrollBy = (x: number, y: number, notch: number) => {
    for (const [axis, by] of [["x", x] as const, ["y", y] as const]) {
      rest.current[axis] += by / notch
      const notches = Math.trunc(rest.current[axis])
      rest.current[axis] -= notches
      for (let left = Math.abs(notches); left > 0; left -= MOST_NOTCHES) {
        const some = Math.sign(notches) * Math.min(left, MOST_NOTCHES)
        send({ type: "wheel", sideways: axis === "x", notches: some, at: at.current })
      }
    }
  }
  const roll = (x: number, y: number) => scrollBy(x, y, LINE_PX)

  const tell = useEffectEvent(send)
  const tellKeys = useEffectEvent(press)
  /** As with the pointer, nothing typed before it has to be whole. */
  const tellSwipe = useEffectEvent((way: Way) => strike(["ControlLeft", SWIPES[way]]))
  const scroll = useEffectEvent(scrollBy)
  const tellText = useEffectEvent(type)
  const used = useEffectEvent(letGo)
  const releaseAll = useEffectEvent(release)
  const hears = useEffectEvent(() => lost.hears(live))
  const counts = useEffectEvent(() => lost.counts(live))
  /** Before a key or a click that goes together with them. */
  const tellModifiers = useEffectEvent((e: KeyboardEvent | MouseEvent) => {
    if (live) for (const code of modifiers.missing(e)) key(keyThere(code, isMac(), system), true)
  })
  const zoom = useEffectEvent(onZoom)
  const drag = useEffectEvent(onDrag)
  const leave = useEffectEvent(onLeave)
  const point = useEffectEvent((place: Place) => {
    at.current = { x: between(place.x), y: between(place.y) }
    onPoint(at.current)
  })

  useEffect(() => {
    if (stream === "paused") lost.pause()
    if (stream !== "live") return
    return () => {
      // The computer has let go of all keys, and its Caps Lock is off at the start of each stream.
      capsLock.current = false
      releaseAll()
    }
  }, [stream, lost])

  useEffect(() => {
    const el = canvas.current
    if (!el || !active) return
    point(at.current)

    const follow = (e: Pick<PointerEvent, "clientX" | "clientY">) => {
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
    /** Where the first finger came down, if on the picture while there is a trackpad to be exact with. */
    let touched: { x: number; y: number } | undefined
    let tapped: { x: number; y: number; at: number } | undefined
    const tap = (which: number) => {
      const again =
        touched &&
        tapped &&
        performance.now() - tapped.at < TWICE_MS &&
        Math.hypot(touched.x - tapped.x, touched.y - tapped.y) < TWICE_PX
      if (touched && !again) follow({ clientX: touched.x, clientY: touched.y })
      tapped = touched && { ...touched, at: performance.now() }
      click(which)
    }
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
    const onTrackpad = {
      move: (x: number, y: number) => {
        movePointer(x, y, reachOf(Math.hypot(x, y), movesAt - movedAt))
        movedAt = movesAt
      },
      scroll: rolls.by,
      zoom,
      click: tap,
      hold: (down: boolean) => {
        button(down, 1)
        drag(down)
      },
      swipe: system === "mac" ? (way: Way) => tellSwipe(way) : undefined,
    }
    const fingers = trackpad(onTrackpad)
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
    const surfaces = pad ? [el, pad] : [el]
    const ends = fingerEnds(surfaces, (id, cancelled) => {
      if (leaveButton(id)) return
      fingers.up(id, cancelled)
      rolls.leave()
    })
    /** Of the mouse. When several were down, the end is told of the last one only. */
    let clicked: number | undefined
    const down = (e: PointerEvent) => {
      if (!(e.currentTarget instanceof HTMLElement) || !(e.target instanceof Element)) return
      e.currentTarget.setPointerCapture(e.pointerId)
      if (isFinger(e)) {
        ends.down(e)
        rolls.stop()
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
        if (e.isPrimary)
          touched = e.currentTarget === el && pad?.checkVisibility() ? { x: e.clientX, y: e.clientY } : undefined
        return fingers.down(e.pointerId, { x: e.clientX, y: e.clientY })
      }
      // The field keeps the focus.
      e.preventDefault()
      field.current?.focus({ preventScroll: true })
      follow(e)
      // The computer knows no others, such as the one that goes back.
      clicked = pressed[e.button]
      if (clicked === undefined) return
      tellModifiers(e)
      button(true, clicked)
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
      if (clicked === undefined) return
      button(false, clicked)
      clicked = undefined
    }
    const wheel = (e: WheelEvent) => {
      e.preventDefault()
      tellModifiers(e)
      const { x, y } = notchesOf(e, system)
      scroll(x, y, 1)
    }
    const menu = (e: Event) => e.preventDefault()
    for (const surface of surfaces) {
      surface.addEventListener("pointerdown", down)
      surface.addEventListener("pointermove", move)
      surface.addEventListener("pointerup", up)
      surface.addEventListener("pointercancel", up)
      surface.addEventListener("contextmenu", menu)
    }
    el.addEventListener("wheel", wheel, { passive: false })
    return () => {
      rolls.stop()
      fingers.end()
      for (const id of [...onButtons.keys()]) leaveButton(id)
      ends.end()
      for (const surface of surfaces) {
        surface.removeEventListener("pointerdown", down)
        surface.removeEventListener("pointermove", move)
        surface.removeEventListener("pointerup", up)
        surface.removeEventListener("pointercancel", up)
        surface.removeEventListener("contextmenu", menu)
      }
      el.removeEventListener("wheel", wheel)
    }
  }, [active, system, canvas, pad, field])

  useEffect(() => {
    const el = field.current
    if (!el) return
    if (!active) {
      // The connection may be gone for a moment, and the person types on.
      const typed = () => lost.pause()
      el.addEventListener("keydown", typed)
      return () => el.removeEventListener("keydown", typed)
    }
    /**
     * Whether the word of an input method is for the computer. To look for it is no rest, however long it takes. One that
     * was begun while nobody listened is not.
     */
    let isWordHeard = false
    const composes = () => {
      isWordHeard &&= counts()
      if (!isWordHeard) lost.pause()
    }
    const begun = () => {
      isWordHeard = true
      composes()
    }
    const key = (e: KeyboardEvent) => {
      const down = e.type === "keydown"
      const known = KEYS[keyThere(e.code, isMac(), system)]
      // The keys of an input method make a word, which comes when it is done.
      if (e.isComposing || e.keyCode === 229) {
        if (!down && modifiers.change(e.code, false, false)) tell({ type: "key", down, key: known! })
        return e.isComposing ? composes() : void counts()
      }
      // The one that stays here: with the keyboard alone there is no other way out.
      if (down && e.key === "Escape" && e.shiftKey && !e.ctrlKey && !e.altKey && !e.metaKey) {
        e.preventDefault()
        e.stopPropagation()
        return leave()
      }
      // A Mac says "down" when Caps Lock goes on and "up" when it goes off, so what counts is the state.
      const locked = e.getModifierState("CapsLock")
      const goesWithOthers = isModifier(e.code)
      const isHeard = goesWithOthers ? hears() : counts()
      if (isHeard) {
        if (locked !== capsLock.current) tellKeys(["CapsLock"])
        capsLock.current = locked
      }
      if (known === undefined) return
      e.preventDefault()
      e.stopPropagation()
      if (e.code === "CapsLock") return
      if (goesWithOthers ? !modifiers.change(e.code, down, isHeard) : !isHeard) return
      if (down && !goesWithOthers) tellModifiers(e)
      const tells = down && !goesWithOthers ? tellsOf(e, isMac(), system) : [down]
      for (const down of tells) tell({ type: "key", down, key: known })
      // Nor does a Mac say it of a key that was down before Command.
      if (!down && e.key === "Meta") releaseAll()
      else if (!down) used()
    }
    const input = (e: InputEvent) => {
      if (e.isComposing) return
      e.preventDefault()
      const softKey = softKeyOf(e.inputType)
      if (softKey) tellKeys([softKey])
      else tellText(e.data ?? e.dataTransfer?.getData("text/plain") ?? "")
    }
    const composed = (e: CompositionEvent) => {
      composes()
      if (isWordHeard) tellText(e.data)
      isWordHeard = true
      fillField(el)
    }
    const blur = () => {
      releaseAll()
      modifiers.forget()
    }
    fillField(el)
    el.addEventListener("keydown", key)
    el.addEventListener("keyup", key)
    el.addEventListener("beforeinput", input)
    el.addEventListener("compositionstart", begun)
    el.addEventListener("compositionend", composed)
    el.addEventListener("blur", blur)
    return () => {
      el.removeEventListener("keydown", key)
      el.removeEventListener("keyup", key)
      el.removeEventListener("beforeinput", input)
      el.removeEventListener("compositionstart", begun)
      el.removeEventListener("compositionend", composed)
      el.removeEventListener("blur", blur)
      blur()
    }
  }, [active, system, field, lost, modifiers])
  return { held: [...held, ...under.flat()], hold, press, keepDown, roll }
}
