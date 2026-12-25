import { WTerm } from "@wterm/dom"
import "@wterm/dom/src/terminal.css"
import { GhosttyCore } from "@wterm/ghostty"
import wasmPath from "@wterm/ghostty/ghostty-vt.wasm?url"
import type { TerminalOutput } from "@veynode/protocol"

import type { Grid, Terminal, TerminalScreen } from "../../../data/terminals"
import { Finger } from "./finger"
import { HeldText } from "./held-text"
import { KeptRows } from "./kept-rows"
import { tellMovedRows } from "./moved-rows"
import { usedRows } from "./used-rows"
import { drag, follow } from "./window"

const HISTORY_LINES = 5000
/** While an edge is dragged the place changes with every frame. The programs hear of it this often. */
const RESIZE_MS = 80
/** What its programs still draw as it comes back is drawn once they have been quiet for so long, */
const SETTLE_MS = 40
/** and at the latest after this. */
const HOLD_MS = 200
/** Nor is the cursor followed before a program has been quiet for so long: it draws in pieces, with the cursor here and there. */
const FOLLOW_MS = 40
/** The box around the text that is selected, in the terminal's place, and how high that is. */
export type Selected = { top: number; bottom: number; left: number; height: number }

/** A wheel that was still for this long starts anew. */
const REST_MS = 150
/** Only there the page itself makes room for the keyboard. */
const onIos = CSS.supports("-webkit-touch-callout", "none")
const COLORS = ["--term-fg", "--term-bg", "--term-cursor", ...Array.from({ length: 16 }, (_, i) => `--term-color-${i}`)]

/**
 * Draws a terminal, with wterm and Ghostty's emulator. It is loaded with the first terminal someone opens. Out of
 * sight it keeps its element, so that it comes back as it was, scrolled and all.
 */
export class Screen implements TerminalScreen {
  readonly #terminal: Terminal
  readonly #element = document.createElement("div")
  readonly #core: GhosttyCore
  readonly #rows: KeptRows
  readonly #resized = new ResizeObserver(() => this.#fitSoon())
  #wterm: WTerm | undefined
  #host: HTMLElement | undefined
  /** The line it was left at. Not at all: at its end. */
  #place: number | undefined
  #fitting = 0
  /** How high its place was when it was last fitted into it. */
  #height = 0
  /** Its place has changed again since the programs heard of it. */
  #outgrown = false
  /** It has just come back: until these it stays as it was drawn last. */
  #settling = 0
  #holding = 0
  /** Printing now. What the emulator says meanwhile is its answer to a program, not what someone typed. */
  #printing = false
  /** Of all the pages that show it, this one answers for it. */
  #isOurs = false
  /** What it is printing now may be answered: it is new, and ours. */
  #answers = false
  /** The colours its programs were last told of, and the letters it was last measured with. */
  #look = { colors: "", font: "", line: 1 }
  /** Its letters have changed, and it is not drawn with them yet. */
  #refitting = 0
  #control = false
  #onControl: (on: boolean) => void = () => {}
  #heldText: HeldText | undefined
  /** A program has the whole screen: an agent, an editor. What was printed before it is out of reach, also for a finger. */
  #isFull = false
  readonly #finger = new Finger(this.#element, (px, at) => this.#drag(px, at))
  /** What a finger or the wheel has moved and the program has not heard of yet: less than a line. */
  #dragged = 0
  #wheeledAt = 0
  /** What is typed for the lines of one move, to be sent together: then the program draws them at once. */
  #gathered: string | undefined
  /** Its place without the keyboard, and how much of it is above that with it. */
  #room = { width: 0, height: 0 }
  #top = 0
  #isShort = false
  #isPaused = false
  #isStarted = false
  /** A finger has moved it: it stays there until something is typed. */
  #isMoved = false
  #following = 0
  #onSelected: (at: Selected | undefined) => void = () => {}
  /** The mouse is still at it. */
  #isSelecting = false
  #telling = 0
  readonly #listening = new AbortController()

  constructor(terminal: Terminal, core: GhosttyCore) {
    this.#terminal = terminal
    this.#core = core
    this.#rows = new KeptRows(core)
    tellMovedRows(core)
    terminal.screen = this
    // Kept as it goes: when the page lets go of the element, it has lost its place already.
    this.#element.addEventListener("scroll", () => {
      const { scrollTop, scrollHeight, clientHeight } = this.#element
      if (!this.#host || this.#refitting > 0) return
      // It got lower, as the keyboard came, and was scrolled to its cursor: nobody has gone back in it.
      if (this.#place === undefined && clientHeight !== this.#height) return
      this.#place = scrollHeight - scrollTop - clientHeight < 5 ? undefined : scrollTop / this.#look.line
      // The field is at the cursor. The keyboard would scroll down to it from what was printed before.
      this.#element.toggleAttribute("data-stack-stay", this.#place !== undefined)
    })
    // Before wterm's own listener.
    this.#element.addEventListener("wheel", (event) => this.#wheeled(event), { capture: true, passive: false })
    this.#element.addEventListener("keydown", ({ key }) => key === "Tab" && this.#keepTab(), { capture: true })
  }

  /**
   * Shows it here. `onControl`: whether the next key is typed with Ctrl. `onSelected`: where text is selected, once it
   * is.
   */
  async attach(
    host: HTMLElement,
    onControl: (on: boolean) => void,
    onSelected: (at: Selected | undefined) => void,
  ): Promise<void> {
    this.#host = host
    this.#onControl = onControl
    this.#onSelected = onSelected
    onControl(this.#control)
    host.append(this.#element)
    const wterm = this.#wterm ?? (await this.#start())
    if (this.#host !== host) return
    this.#scrollBack()
    this.#keepSize()
    this.#resized.observe(host)
    if (!this.#isPaused) await this.#open(wterm)
    this.themeChanged()
  }

  #open(wterm: WTerm): Promise<void> {
    this.#hold(wterm)
    return this.#terminal.open(this.#fits())
  }

  /** Another page covers it: the shell goes on, and this one hears of it when it is seen again. */
  pause(): void {
    this.#isPaused = true
    this.#rest()
  }

  resume(): void {
    if (!this.#isPaused) return
    this.#isPaused = false
    // One that has not started yet opens by itself.
    if (this.#host && this.#wterm && this.#isStarted) this.#open(this.#wterm).catch(() => {})
  }

  #rest(): void {
    this.#terminal.close()
    clearTimeout(this.#settling)
    clearTimeout(this.#holding)
    this.#holding = 0
    this.#wterm?.setRenderingPaused(true)
  }

  detach(): void {
    if (!this.#host) return
    this.#host = undefined
    this.#isPaused = false
    this.#resized.disconnect()
    this.#finger.stop()
    clearTimeout(this.#following)
    clearTimeout(this.#fitting)
    this.#fitting = 0
    this.#rest()
    cancelAnimationFrame(this.#telling)
    this.#onSelected(undefined)
    this.#element.remove()
    this.#terminal.leave()
  }

  show(output: TerminalOutput): void {
    const wterm = this.#wterm
    if (!wterm) return
    this.#printing = true
    const prints = output.bytes.length > 0
    if (!prints || output.answers) this.#isOurs = output.answers
    this.#answers = prints && output.answers
    try {
      if (output.cols !== wterm.cols || output.rows !== wterm.rows) this.#resize(wterm, output)
      if (prints) {
        this.#rows.makeRoom(output.bytes)
        wterm.write(output.bytes)
      }
    } finally {
      this.#printing = false
    }
    this.#trim()
    this.#settle(wterm)
    if (this.#isFull !== this.#core.usingAltScreen()) this.#fullChanged()
    else if (this.#isShort) this.#followSoon()
  }

  /**
   * With the size of a larger page it is higher than its place, and what is printed may be far above its end. It ends
   * where that does, so that whoever opens it or types in it sees that, not blank rows: see shell.css.
   */
  #trim(): void {
    const { style } = this.#element
    if (this.#isOurs || this.#core.usingAltScreen()) return void style.removeProperty("--shell-grid")
    const [used, all, before] = [usedRows(this.#core), this.#core.getRows(), this.#core.getScrollbackCount()].map(
      (rows) => `${rows} * var(--term-row-height)`,
    )
    style.setProperty("--shell-grid", `calc(${before} + clamp(${used}, 100%, ${all}))`)
    this.#stayAtEnd()
  }

  #stayAtEnd(): void {
    if (this.#place === undefined) this.#element.scrollTop = this.#element.scrollHeight
  }

  /**
   * While it was away, another page that shows it may have had its size. It gets this one's back with the focus, a
   * moment after it came: drawn at once, it would be seen in the other size first.
   */
  #hold(wterm: WTerm): void {
    wterm.setRenderingPaused(true)
    this.#holding = window.setTimeout(() => this.#draw(wterm), HOLD_MS)
  }

  #settle(wterm: WTerm): void {
    if (this.#holding === 0) return
    clearTimeout(this.#settling)
    const { cols, rows } = this.#fits()
    if (cols === wterm.cols && rows === wterm.rows)
      this.#settling = window.setTimeout(() => this.#draw(wterm), SETTLE_MS)
  }

  #draw(wterm: WTerm): void {
    clearTimeout(this.#settling)
    clearTimeout(this.#holding)
    this.#holding = 0
    wterm.setRenderingPaused(false)
  }

  /** Otherwise its first lines or its last ones are out of sight. Where another page set the size, it stays. */
  fit({ cols, rows }: Grid): void {
    const wterm = this.#wterm
    if (!wterm || !this.#isOurs || (cols === wterm.cols && rows === wterm.rows)) return
    this.#printing = true
    this.#answers = false
    try {
      this.#resize(wterm, { cols, rows })
    } finally {
      this.#printing = false
    }
  }

  /** The programs that asked for it hear of its colours. Other letters leave room for more of it, or less. */
  themeChanged(): void {
    if (!this.#host || !this.#wterm) return
    const before = this.#look
    this.#look = this.#lookNow()
    if (this.#look.font !== before.font) void this.#refit()
    if (this.#look.colors === before.colors) return
    this.#printing = true
    this.#answers = this.#isOurs
    try {
      // Null: as the page's styles have them.
      this.#wterm.setThemeColors(null)
    } finally {
      this.#printing = false
    }
  }

  end(): void {
    this.detach()
    this.#listening.abort()
    this.#heldText?.end()
    this.#wterm?.destroy()
  }

  focus(): void {
    this.#wterm?.focus()
  }

  /** The next key is typed with Ctrl: a phone's keyboard has none. */
  holdControl(on: boolean): void {
    this.#control = on
    this.#onControl(on)
  }

  /** As a keyboard would: what it sends depends on what the program asked for. */
  press(key: string, code: string, held: { ctrlKey?: boolean; shiftKey?: boolean } = {}): void {
    const init = { key, code, ctrlKey: this.#control, cancelable: true, ...held }
    if (this.#control) this.holdControl(false)
    this.#heldText?.release()
    this.#stopMoving()
    // With text selected Ctrl C would copy it, which on a phone the menu beside the text does.
    const selection = document.getSelection()
    if (init.ctrlKey && selection && !selection.isCollapsed) selection.removeAllRanges()
    this.#key(key, init)
  }

  #key(key: string, init: KeyboardEventInit = { code: key, cancelable: true }): void {
    const field = this.#element.querySelector("textarea")
    field?.dispatchEvent(new KeyboardEvent("keydown", { ...init, key }))
    field?.dispatchEvent(new KeyboardEvent("keyup", { ...init, key }))
  }

  /**
   * wterm leaves a Tab that comes after Escape to the page, and the focus goes with it. Here it is the program's: in
   * Claude Code the one stops it and the other changes its mode. A key of an input method ends that, and is not sent.
   */
  #keepTab(): void {
    const key = new KeyboardEvent("keydown", { key: "Process", isComposing: true })
    this.#element.querySelector("textarea")?.dispatchEvent(key)
  }

  /** What is typed is in view again. */
  #stopMoving(): void {
    this.#finger.stop()
    if (!this.#isMoved) return
    this.#isMoved = false
    this.#follow()
  }

  /** As a keyboard would: a program that asked for it hears that it was not typed. */
  async paste(): Promise<void> {
    const clipboardData = new DataTransfer()
    clipboardData.setData("text/plain", await navigator.clipboard.readText())
    const event = new ClipboardEvent("paste", { clipboardData, cancelable: true })
    this.#heldText?.release()
    this.#element.querySelector("textarea")?.dispatchEvent(event)
  }

  /** What is selected: a line that was wrapped is one line. */
  get selectedText(): string {
    return this.#wterm?.getSelectionText() ?? ""
  }

  /** wterm's own listener says what is copied. */
  copy(): boolean {
    const isCopied = document.execCommand("copy")
    if (isCopied) this.deselect()
    return isCopied
  }

  deselect(): void {
    this.#heldText?.release()
    this.#wterm?.clearSelection()
    this.#tellSoon()
  }

  #listenToSelection(): void {
    const { signal } = this.#listening
    const start = ({ pointerType }: PointerEvent) => {
      // Of a finger that drags the end of a selection iOS never says that it let go.
      if (pointerType !== "mouse") return
      this.#isSelecting = true
      this.#onSelected(undefined)
    }
    const end = () => {
      if (!this.#isSelecting) return
      this.#isSelecting = false
      this.#tellSoon()
    }
    this.#element.addEventListener("pointerdown", start, { signal })
    for (const kind of ["pointerup", "pointercancel"]) document.addEventListener(kind, end, { signal })
    for (const kind of ["selectionchange", "keyup"]) document.addEventListener(kind, () => this.#tellSoon(), { signal })
    this.#element.addEventListener("scroll", () => this.#tellSoon(), { signal })
    // All of it is selected without the browser's selection, and only this says so.
    const marks = new MutationObserver(() => this.#tellSoon())
    marks.observe(this.#element, { attributeFilter: ["class"] })
    signal.addEventListener("abort", () => marks.disconnect())
  }

  #tellSoon(): void {
    cancelAnimationFrame(this.#telling)
    this.#telling = requestAnimationFrame(() => this.#tell())
  }

  #tell(): void {
    const host = this.#host
    if (!host || this.#isSelecting) return
    if (!this.selectedText.trim()) return this.#onSelected(undefined)
    const { top, left, height } = host.getBoundingClientRect()
    const selection = document.getSelection()
    // All of it, or a rectangle: that is not the browser's selection.
    if (!selection || selection.isCollapsed) return this.#onSelected({ top: 0, bottom: height, left: 0, height })
    const box = selection.getRangeAt(0).getBoundingClientRect()
    this.#onSelected({ top: box.top - top, bottom: box.bottom - top, left: box.left - left, height })
  }

  async #start(): Promise<WTerm> {
    // It takes the focus when it starts, which on a phone brings up the keyboard.
    this.#element.inert = true
    const wterm = new WTerm(this.#element, {
      core: this.#core,
      autoResize: false,
      scrollbackLines: HISTORY_LINES,
      onData: (text) => this.#typed(text),
    })
    this.#wterm = wterm
    keepScrolled(wterm)
    this.#look = this.#lookNow()
    await wterm.init()
    const field = this.#element.querySelector("textarea")
    // How to leave it with Escape and Tab, which does not work here.
    field?.removeAttribute("aria-description")
    for (const kind of ["keydown", "input"])
      field?.addEventListener(kind, ({ isTrusted }) => isTrusted && this.#stopMoving())
    if (field) this.#heldText = new HeldText(this.#element, field)
    this.#listenToSelection()
    // On a phone its own listener, which is before this one, goes to the end to take the focus. Typing goes there too.
    this.#element.addEventListener("click", () => {
      if (this.#place === undefined) return
      // Who taps where the cursor is in view wants to type there. The keyboard would cover it.
      if (matchMedia("(pointer: coarse)").matches && this.#showsCursor(this.#place)) this.#place = undefined
      this.#scrollBack()
    })
    // How many columns fit is measured with the font it is drawn in. If it does not load, the next one draws it.
    await this.#fontLoaded()
    this.#element.inert = false
    this.#isStarted = true
    return wterm
  }

  #lookNow() {
    const style = getComputedStyle(this.#element)
    return {
      colors: COLORS.map((name) => style.getPropertyValue(name)).join(),
      font: `${style.fontSize} ${style.fontFamily}`,
      line: parseFloat(style.getPropertyValue("--term-row-height")),
    }
  }

  async #fontLoaded(): Promise<void> {
    await document.fonts.load(this.#look.font).catch(() => {})
  }

  /** The same line stays at the top, or the end in view. */
  async #refit(): Promise<void> {
    this.#refitting++
    await this.#fontLoaded()
    // It measures them by itself, and draws all it has with them.
    await new Promise((resolve) => setTimeout(resolve, RESIZE_MS))
    this.#refitting--
    if (!this.#host || this.#refitting > 0) return
    this.#scrollBack()
    this.#terminal.resize(this.#fits())
  }

  #scrollBack(): void {
    this.#element.scrollTop = this.#place === undefined ? this.#element.scrollHeight : this.#place * this.#look.line
    // It hears of its place before it draws again, or it goes to its end.
    this.#element.dispatchEvent(new Event("scroll"))
  }

  /** It goes on at its end only if it is there now. */
  #resize(wterm: WTerm, { cols, rows }: Grid): void {
    this.#stayAtEnd()
    this.#rows.willResize()
    wterm.resize(cols, rows)
  }

  #fullChanged(): void {
    this.#isFull = this.#core.usingAltScreen()
    this.#finger.listen(this.#isFull)
    this.#isMoved = false
    if (this.#host) this.#fitSoon()
  }

  /** It is as high as without the keyboard while a program has the whole screen: see window.ts. */
  #keepSize(): void {
    const host = this.#host
    if (!host) return
    const { clientWidth: width, clientHeight: height } = host
    if (!document.documentElement.hasAttribute("data-stack-keyboard")) this.#room = { width, height }
    const room = this.#room
    // Before the keyboard comes, too: where iOS sees the field behind it, even for a moment, it moves the page.
    const isKept = onIos && this.#isFull && width === room.width && height <= room.height
    this.#isShort = isKept && height < room.height
    this.#element.toggleAttribute("data-kept", isKept)
    this.#element.style.setProperty("--shell-height", isKept ? `${room.height}px` : "100%")
    // The keyboard's controller would scroll to the line that is typed in as well.
    host.toggleAttribute("data-stack-stay", isKept)
    if (this.#isShort) return this.#follow()
    this.#isMoved = false
    this.#element.style.transform = ""
    this.#element.style.removeProperty("--shell-field")
  }

  #followSoon(): void {
    clearTimeout(this.#following)
    this.#following = window.setTimeout(() => this.#follow(), FOLLOW_MS)
  }

  #follow(): void {
    const host = this.#host
    if (!host || !this.#isShort) return
    const now = { top: this.#top, height: host.clientHeight, whole: this.#room.height }
    if (this.#isMoved) return this.#moveTo(drag(now, 0).top)
    const { visible } = this.#core.getCursor()
    this.#moveTo(follow(now, visible ? { top: this.#cursorTop(), height: this.#look.line } : undefined))
  }

  /** Its end is at the end of its place by itself: see shell.css. */
  #moveTo(top: number): void {
    this.#top = top
    const below = this.#room.height - (this.#host?.clientHeight ?? 0) - top
    this.#element.style.transform = below > 0 ? `translateY(${below}px)` : ""
    this.#keepField()
  }

  /** The field is at the cursor. With that behind the keyboard, iOS would move the page to show it. */
  #keepField(): void {
    const { line } = this.#look
    const cursor = this.#cursorTop()
    const last = this.#top + (this.#host?.clientHeight ?? 0) - line
    const seen = Math.max(this.#top, Math.min(cursor, last))
    this.#element.style.setProperty("--shell-field", `${seen - cursor}px`)
  }

  #cursorTop(): number {
    return parseFloat(getComputedStyle(this.#element).paddingTop) + this.#core.getCursor().row * this.#look.line
  }

  /** Whether the line that is typed in is in view with this one at the top. */
  #showsCursor(place: number): boolean {
    const above = this.#core.getScrollbackCount() - place
    const top = above * this.#look.line + this.#cursorTop()
    return top >= 0 && top + this.#look.line <= this.#element.clientHeight
  }

  /** The part above the keyboard first, and then the program's own lines. */
  #drag(px: number, at: { x: number; y: number }): void {
    const host = this.#host
    if (!host) return
    let left = px
    if (this.#isShort) {
      const moved = drag({ top: this.#top, height: host.clientHeight, whole: this.#room.height }, px)
      this.#isMoved = true
      this.#moveTo(moved.top)
      left = moved.left
    }
    // Back again: what was left the other way is over.
    if (left * this.#dragged < 0) this.#dragged = 0
    this.#dragged += left
    const hasWheel = this.#core.mouseTracking() !== 0
    const { line } = this.#look
    this.#gathered = ""
    for (; Math.abs(this.#dragged) >= line; this.#dragged -= Math.sign(this.#dragged) * line) {
      const isDown = this.#dragged > 0
      if (hasWheel) this.#wheel(isDown ? line : -line, at)
      // As terminals do where a program does not ask for the mouse, such as `less`.
      else this.#key(isDown ? "ArrowDown" : "ArrowUp")
    }
    const text = this.#gathered
    this.#gathered = undefined
    if (text) this.#terminal.type(text)
  }

  /**
   * A trackpad says up to 120 times a second how far it moved, often by less than a line. wterm would tell the program
   * of a line each time: too fast for a slow finger, too slow for a quick one.
   */
  #wheeled(event: WheelEvent): void {
    const { deltaX, deltaY, deltaMode, clientX: x, clientY: y } = event
    const isPlain = !event.shiftKey && !event.ctrlKey && !event.altKey && Math.abs(deltaY) >= Math.abs(deltaX)
    const isTheirs = this.#core.mouseTracking() !== 0 || this.#core.usingAltScreen()
    // One that is not trusted is from `#wheel`. Away from its end, the page scrolls it.
    if (!event.isTrusted || !isPlain || !isTheirs || this.#place !== undefined) return
    event.preventDefault()
    event.stopImmediatePropagation()
    const inLines = deltaMode === WheelEvent.DOM_DELTA_LINE
    const inPages = deltaMode === WheelEvent.DOM_DELTA_PAGE
    const { line } = this.#look
    const px = deltaY * (inLines ? line : inPages ? this.#element.clientHeight : 1)
    const isFirst = event.timeStamp - this.#wheeledAt > REST_MS
    this.#wheeledAt = event.timeStamp
    if (isFirst) this.#dragged = 0
    // One slow notch of a mouse is a few pixels, and has to do something.
    this.#drag(isFirst ? Math.sign(px) * Math.max(Math.abs(px), line) : px, { x, y })
  }

  #wheel(deltaY: number, { x: clientX, y: clientY }: { x: number; y: number }): void {
    const init = { deltaY, clientX, clientY, bubbles: true, cancelable: true }
    this.#element.querySelector(".term-grid")?.dispatchEvent(new WheelEvent("wheel", init))
  }

  #typed(text: string): void {
    if (this.#printing) {
      if (this.#answers) this.#terminal.type(text)
    } else if (this.#control && /^[a-z@[\\\]^_ ]$/i.test(text)) {
      this.press(text, /[a-z]/i.test(text) ? `Key${text.toUpperCase()}` : "")
    } else if (this.#gathered !== undefined) this.#gathered += text
    else this.#terminal.type(text)
  }

  /** At once the first time: as the keyboard goes, what it covered stays empty until the program has drawn it. */
  #fitSoon(): void {
    // On its way with the keyboard the page is a few px higher than before: only where that ends is a size for it.
    if (document.documentElement.matches('[data-stack-gliding][data-stack-keyboard=""]')) {
      this.#outgrown = true
      this.#fitting ||= window.setTimeout(() => this.#fitAgain(), RESIZE_MS)
      return
    }
    this.#keepSize()
    // With another page's size none comes for it, with which it would go there.
    if (!this.#isOurs) this.#stayAtEnd()
    this.#outgrown = this.#fitting > 0
    if (this.#outgrown) return
    this.#terminal.resize(this.#fits())
    this.#fitting = window.setTimeout(() => {
      this.#height = this.#element.clientHeight
      this.#fitAgain()
    }, RESIZE_MS)
  }

  #fitAgain(): void {
    this.#fitting = 0
    if (this.#outgrown) this.#fitSoon()
  }

  /** How much of a terminal there is room for. */
  #fits(): Grid {
    const probe = document.createElement("div")
    probe.className = "term-row"
    probe.style.cssText = "position: absolute; visibility: hidden; width: max-content"
    probe.textContent = "W".repeat(100)
    this.#element.querySelector(".term-grid")?.append(probe)
    const { width, height } = probe.getBoundingClientRect()
    probe.remove()
    const { paddingLeft, paddingRight, paddingTop, paddingBottom } = getComputedStyle(this.#element)
    const inner = {
      width: this.#element.clientWidth - parseFloat(paddingLeft) - parseFloat(paddingRight),
      height: this.#element.clientHeight - parseFloat(paddingTop) - parseFloat(paddingBottom),
    }
    const between = (least: number, value: number, most: number) => Math.max(least, Math.min(Math.floor(value), most))
    return {
      cols: between(2, (inner.width * 100) / width || 80, 1000),
      rows: between(1, inner.height / height || 24, 500),
    }
  }
}

/**
 * wterm goes to the top each time it draws one that has no history, as if that always fitted. One with the size of a
 * larger page does not: it would jump up from wherever it was scrolled to.
 */
function keepScrolled(wterm: WTerm): void {
  const scroll = wterm["_scrollRender"]
  wterm["_scrollRender"] = (frame: { followOutput: boolean; restoreScroll: boolean }) => {
    if (frame.followOutput || frame.restoreScroll) scroll.call(wterm, frame)
  }
}

const screens = new WeakMap<Terminal, Promise<Screen>>()

/** The one screen of a terminal. */
export function screenOf(terminal: Terminal): Promise<Screen> {
  const known = screens.get(terminal)
  if (known) return known
  const screen = GhosttyCore.load({ wasmPath, scrollbackLines: HISTORY_LINES }).then(
    (core) => new Screen(terminal, core),
  )
  screens.set(terminal, screen)
  // The next try loads it again.
  screen.catch(() => screens.delete(terminal))
  return screen
}
