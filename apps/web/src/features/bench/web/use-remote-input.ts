import { type RefObject, useEffect, useEffectEvent, useState } from "react"

import { fingerEnds } from "../../../shell/finger-ends"
import { isMac } from "../../../shell/shortcuts"
import { fillField } from "../../../shell/soft-keyboard"
import { fingersOn, type Point } from "./fingers"
import type { Keys } from "./in-page"
import { modifiersOf, pressOf, softPressOf } from "./keys"
import type { LivePage } from "./page"
import { usePageView } from "./use-page"

const BUTTONS = ["left", "middle", "right", "back", "forward"]
const CLICKS_MS = 400
const CLICKS_PX = 4
const LINE_PX = 40
/** After this a finger that rests has asked for a menu, as on a phone. */
const HOLD_MS = 500
const HOLD_PX = 10
/** A finger is told of so often at least, if this device says so. */
const STEP_MS = 14

/** The phone is to show the keyboard that the field of the page wants. */
function keysFor(field: HTMLTextAreaElement | null, { mode, enter }: Keys) {
  if (!field) return
  if (field.inputMode !== mode) field.inputMode = mode
  if (field.enterKeyHint !== enter) field.enterKeyHint = enter
}

/**
 * The person's pointer, fingers and keys on the picture of a page. `offersKeys`: they pressed a field with a finger, and
 * the browser shows its keyboard only when they press once more: `writes` is for that button.
 */
export function useRemoteInput({
  page,
  canvas,
  field,
  scale,
  active,
  pads,
}: {
  page: LivePage
  canvas: RefObject<HTMLCanvasElement | null>
  field: RefObject<HTMLTextAreaElement | null>
  scale: number
  active: boolean
  /** Fingers use a trackpad, which `use-page-pad.ts` hears. */
  pads: boolean
}) {
  const { inField, keys } = usePageView(page)
  const [isWriting, setWriting] = useState(false)
  const [wasTouched, setTouched] = useState(false)
  const touched = pads || wasTouched
  const scaleNow = useEffectEvent(() => scale)

  useEffect(() => {
    const el = canvas.current
    if (!el || !active) return
    const mac = isMac()
    const at = (e: MouseEvent): Point => {
      const box = el.getBoundingClientRect()
      // The picture may be drawn larger than it is laid out.
      const by = scaleNow() * page.zoom * (box.width / el.offsetWidth)
      return { x: (e.clientX - box.left) / by, y: (e.clientY - box.top) / by }
    }
    const held = (e: MouseEvent) => modifiersOf(e, mac, page.isMac)
    const mouse = (type: string, e: PointerEvent, more: object) =>
      page.tell("Input.dispatchMouseEvent", { type, ...at(e), modifiers: held(e), buttons: e.buttons, ...more })

    /** What moves goes once for each picture: what came before it would not be seen. */
    let moving = 0
    let moved: (() => void) | undefined
    let rolled: (() => void) | undefined
    const settle = () => {
      cancelAnimationFrame(moving)
      moving = 0
      const [move, roll] = [moved, rolled]
      moved = rolled = undefined
      move?.()
      roll?.()
    }
    const soon = () => void (moving ||= requestAnimationFrame(settle))
    const later = (move: () => void) => {
      moved = move
      soon()
    }

    let last = { x: 0, y: 0, at: 0, times: 0 }
    const fingers = fingersOn()
    /** When the last thing was that the page was told of a finger. */
    let steppedAt = 0
    /** `at`: when that was, as an event has it. */
    const touch = (type: string, at: number) => {
      steppedAt = at
      page.tell("Input.dispatchTouchEvent", {
        ...{ type, ...page.timeOf(at) },
        touchPoints: type === "touchEnd" || type === "touchCancel" ? [] : fingers.points(),
      })
    }
    /** The browser of the page sees no long press in what it is sent, but knows a right click. */
    let holding: { timer: ReturnType<typeof setTimeout>; x: number; y: number } | undefined
    /** It has asked for it, and is still down. */
    let isHeld = false
    /** Where a finger that has selected a word is taken along the text. */
    let selects = false
    const letGo = () => {
      clearTimeout(holding?.timer)
      holding = undefined
    }
    const hold = (e: PointerEvent) => {
      const timer = setTimeout(() => {
        holding = undefined
        isHeld = true
        for (const type of ["mousePressed", "mouseReleased"]) mouse(type, e, { button: "right", clickCount: 1 })
      }, HOLD_MS)
      holding = { timer, x: e.clientX, y: e.clientY }
    }
    const ends = fingerEnds([el], (id, cancelled, e) => {
      letGo()
      settle()
      isHeld = false
      if (selects) {
        selects = false
        fingers.lift(id)
        return void page.selectedAll()
      }
      // A fast one may come to its last place only as it is lifted.
      const last = !cancelled && e.type === "pointerup" ? at(e as PointerEvent) : undefined
      const before = fingers.points().length === 1 ? fingers.points()[0] : undefined
      if (last && before && Math.hypot(last.x - before.x, last.y - before.y) >= 1) {
        fingers.put(id, last)
        touch("touchMove", e.timeStamp)
      }
      fingers.lift(id)
      const isOver = fingers.points().length === 0
      // What the menu is about is not pressed as well.
      touch(cancelled || page.view().menu ? "touchCancel" : isOver ? "touchEnd" : "touchMove", e.timeStamp)
    })
    /** Whether the finger is on something to write in, as soon as the page has said so. */
    let willWrite = false
    /** It was given the keyboard before the page had said that itself. */
    let isGuess = false
    let byFinger = false
    const isFinger = (e: PointerEvent) => e.pointerType === "touch" || page.isTouched

    const down = (e: PointerEvent) => {
      if (pads && e.pointerType === "touch") return
      el.setPointerCapture(e.pointerId)
      settle()
      byFinger = e.pointerType === "touch"
      if (isFinger(e)) {
        page.clickedAt = undefined
        setTouched(e.pointerType === "touch")
        ends.down(e)
        fingers.put(e.pointerId, at(e))
        const known = e.pointerType === "touch" ? page.fieldIn(at(e)) : undefined
        willWrite = known !== undefined
        isGuess = false
        page.touched()
        if (known) keysFor(field.current, known.keys)
        if (e.pointerType === "touch")
          void page.isFieldAt(at(e)).then(
            (is) => {
              willWrite = is
              // It was one a moment ago.
              if (!is && isGuess) field.current?.blur()
              isGuess = false
            },
            () => {},
          )
        else e.preventDefault()
        touch("touchStart", e.timeStamp)
        letGo()
        if (e.pointerType === "touch" && fingers.points().length === 1) hold(e)
        if (e.pointerType !== "touch") field.current?.focus({ preventScroll: true })
        return
      }
      e.preventDefault()
      page.clickedAt = { x: e.clientX, y: e.clientY }
      setTouched(false)
      field.current?.focus({ preventScroll: true })
      const isNear = Math.hypot(e.clientX - last.x, e.clientY - last.y) < CLICKS_PX && e.timeStamp - last.at < CLICKS_MS
      last = { x: e.clientX, y: e.clientY, at: e.timeStamp, times: isNear ? last.times + 1 : 1 }
      mouse("mousePressed", e, { button: BUTTONS[e.button] ?? "left", clickCount: last.times })
    }
    const move = (e: PointerEvent) => {
      if (pads && e.pointerType === "touch") return
      if (isFinger(e)) {
        if (!fingers.has(e.pointerId)) return
        // While this page is busy, steps of a swipe come as one: without those in between it would count as standing still.
        const missed = fingers.points().length === 1 && !isHeld ? (e.getCoalescedEvents?.() ?? []) : []
        for (const one of missed) {
          if (one.timeStamp - steppedAt < STEP_MS || e.timeStamp - one.timeStamp < STEP_MS) continue
          settle()
          fingers.put(e.pointerId, at(one))
          touch("touchMove", one.timeStamp)
        }
        fingers.put(e.pointerId, at(e))
        const { menu } = page.view()
        if (isHeld && !selects && menu?.text && !menu.field && !menu.link) {
          selects = true
          page.tell("Input.dispatchTouchEvent", { type: "touchCancel", touchPoints: [] })
        }
        if (selects) return later(() => page.selectTo(at(e)))
        if (holding && Math.hypot(e.clientX - holding.x, e.clientY - holding.y) > HOLD_PX) letGo()
        return later(() => touch("touchMove", e.timeStamp))
      }
      later(() => mouse("mouseMoved", e, { button: e.buttons & 1 ? "left" : e.buttons & 2 ? "right" : "none" }))
    }
    const up = (e: PointerEvent) => {
      if (isFinger(e)) return
      settle()
      mouse("mouseReleased", e, { button: BUTTONS[e.button] ?? "left", clickCount: last.times })
    }
    // In the tap itself, or iOS shows no keyboard. Once it is there, the fields for a sign-in can take it over.
    const click = () => {
      if (willWrite) {
        isGuess = true
        field.current?.focus({ preventScroll: true })
      }
      if (byFinger) page.tapped()
    }
    let [rollX, rollY] = [0, 0]
    const wheel = (e: WheelEvent) => {
      e.preventDefault()
      const unit = e.deltaMode === WheelEvent.DOM_DELTA_PIXEL ? 1 : LINE_PX
      rollX += e.deltaX * unit
      rollY += e.deltaY * unit
      rolled = () => {
        const roll = { type: "mouseWheel", ...at(e), modifiers: held(e), deltaX: rollX, deltaY: rollY }
        page.tell("Input.dispatchMouseEvent", roll)
        ;[rollX, rollY] = [0, 0]
      }
      soon()
    }
    const menu = (e: Event) => e.preventDefault()
    el.addEventListener("pointerdown", down)
    el.addEventListener("pointermove", move)
    el.addEventListener("pointerup", up)
    el.addEventListener("pointercancel", up)
    el.addEventListener("click", click)
    el.addEventListener("wheel", wheel, { passive: false })
    el.addEventListener("contextmenu", menu)
    return () => {
      cancelAnimationFrame(moving)
      letGo()
      ends.end()
      if (fingers.points().length > 0) page.tell("Input.dispatchTouchEvent", { type: "touchCancel", touchPoints: [] })
      el.removeEventListener("pointerdown", down)
      el.removeEventListener("pointermove", move)
      el.removeEventListener("pointerup", up)
      el.removeEventListener("pointercancel", up)
      el.removeEventListener("click", click)
      el.removeEventListener("wheel", wheel)
      el.removeEventListener("contextmenu", menu)
    }
  }, [page, canvas, field, active, pads])

  useEffect(() => {
    const el = field.current
    if (!el || !active) return
    const mac = isMac()
    const write = (text: string) => void (text && page.tell("Input.insertText", { text }))
    const press = (down: boolean, e: Parameters<typeof pressOf>[1], held = modifiersOf(e, mac, page.isMac)) =>
      page.tell("Input.dispatchKeyEvent", pressOf(down, e, held, page.isMac))
    const copy = async (cuts: boolean) => {
      // With nothing to copy, what is on the clipboard stays there.
      const text = page.selected().then((said) => said || Promise.reject(new Error("Nothing is selected")))
      // At once, with what is not there yet: a browser lets a page copy only in the press itself.
      await navigator.clipboard.write([
        new ClipboardItem({ "text/plain": text.then((said) => new Blob([said], { type: "text/plain" })) }),
      ])
      if (cuts) press(true, softPressOf("deleteContentBackward")!)
    }
    const key = (e: KeyboardEvent) => {
      // The keys of an input method make a word, which comes when it is done.
      if (e.isComposing || e.keyCode === 229) return
      const down = e.type === "keydown"
      const main = mac ? e.metaKey : e.ctrlKey
      const letter = e.key.toLowerCase()
      // What is on the clipboard of this device comes as the browser's own event.
      if (main && letter === "v") return
      e.preventDefault()
      e.stopPropagation()
      if (main && down && !e.shiftKey && !e.altKey) {
        if (letter === "r") return page.reload()
        if (letter === "f" && page.onFind) return page.onFind()
        const step = ({ "=": 1, "+": 1, "-": -1, "0": 0 } as const)[letter]
        if (step !== undefined && page.onZoom) return page.onZoom(step)
        if (letter === "c" || letter === "x") return void copy(letter === "x").catch(() => {})
      }
      // Windows has the key for the third sign on a key as Control and Alt together.
      press(down, e, e.getModifierState("AltGraph") ? 0 : undefined)
    }
    const input = (e: InputEvent) => {
      if (e.isComposing) return
      e.preventDefault()
      const soft = softPressOf(e.inputType)
      if (soft) {
        press(true, soft)
        return press(false, soft)
      }
      write(e.data ?? "")
    }
    const paste = (e: ClipboardEvent) => {
      e.preventDefault()
      write(e.clipboardData?.getData("text/plain") ?? "")
    }
    const composing = (e: CompositionEvent) =>
      page.tell("Input.imeSetComposition", { text: e.data, selectionStart: e.data.length, selectionEnd: e.data.length })
    const composed = (e: CompositionEvent) => {
      write(e.data)
      fillField(el)
    }
    const focus = () => setWriting(true)
    const blur = () => setWriting(false)
    fillField(el)
    el.addEventListener("keydown", key)
    el.addEventListener("keyup", key)
    el.addEventListener("beforeinput", input)
    el.addEventListener("paste", paste)
    el.addEventListener("compositionupdate", composing)
    el.addEventListener("compositionend", composed)
    el.addEventListener("focus", focus)
    el.addEventListener("blur", blur)
    return () => {
      el.removeEventListener("keydown", key)
      el.removeEventListener("keyup", key)
      el.removeEventListener("beforeinput", input)
      el.removeEventListener("paste", paste)
      el.removeEventListener("compositionupdate", composing)
      el.removeEventListener("compositionend", composed)
      el.removeEventListener("focus", focus)
      el.removeEventListener("blur", blur)
    }
  }, [page, field, active])

  // Also when the focus goes on to another field while the keyboard is there.
  useEffect(() => keysFor(field.current, keys), [field, keys])

  // A keyboard on the screen goes when there is nothing to write in any more.
  useEffect(() => {
    if (touched && !inField) field.current?.blur()
  }, [field, touched, inField])

  return {
    offersKeys: active && touched && inField && !isWriting,
    writes: () => field.current?.focus({ preventScroll: true }),
  }
}
