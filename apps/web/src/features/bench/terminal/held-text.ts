/** What a finger has to rest, and how far it may stray meanwhile, as for iOS's own. */
const HOLD_MS = 500
const STRAY_PX = 10
/** The name shell.css has a look for. */
const HIGHLIGHT = "held-text"

/** Where the word at `at` begins and ends. A path, an address or an option with its value is one. */
export function wordAt(text: string, at: number): { start: number; end: number } | undefined {
  const [before] = /[^\s"'`()[\]{}<>|,;│]*$/.exec(text.slice(0, at))!
  const [after] = /^[^\s"'`()[\]{}<>|,;│]*/.exec(text.slice(at))!
  return before || after ? { start: at - before.length, end: at + after.length } : undefined
}

/**
 * Text selected with a finger while the keyboard is up. iOS selects nothing outside of the field that is typed in then,
 * however long the finger rests. Here it does: the word under it, and all it is dragged over from there. The field keeps
 * the focus, and with it the keyboard. iOS does not draw such a selection, so it is highlighted.
 */
export class HeldText {
  readonly #element: HTMLElement
  readonly #field: HTMLTextAreaElement
  readonly #listening = new AbortController()
  #held = false
  #timer = 0
  #finger: { x: number; y: number; strayed: boolean } | undefined
  /** The word the finger came down on, while it is still down. */
  #word: Range | undefined

  constructor(element: HTMLElement, field: HTMLTextAreaElement) {
    this.#element = element
    this.#field = field
    if (!CSS.supports("-webkit-touch-callout", "none") || !CSS.highlights) return
    const { signal } = this.#listening
    const move = (event: TouchEvent) => this.#move(event)
    element.addEventListener("touchstart", (event) => this.#start(event), { passive: true, signal })
    element.addEventListener("touchend", (event) => this.#end(event), { signal })
    element.addEventListener("touchcancel", () => this.#letGo(), { signal })
    // What is typed goes to where the selection is, so it has to be in the field again. ⌘C on a keyboard needs it here.
    element.addEventListener("keydown", ({ metaKey }) => metaKey || this.release(), { capture: true, signal })
    document.addEventListener("selectionchange", () => this.#update(), { signal })
    // Scrolling waits for a listener that may refuse it, so there is one only while it is needed.
    field.addEventListener("focus", () => element.addEventListener("touchmove", move, { passive: false }), { signal })
    field.addEventListener(
      "blur",
      () => {
        element.removeEventListener("touchmove", move)
        this.#letGo()
        this.#update()
      },
      { signal },
    )
  }

  /** Nothing is selected any more, and what is typed goes to the field. */
  release(): void {
    if (!this.#held) return
    this.#field.setSelectionRange(this.#field.value.length, this.#field.value.length)
    this.#update()
  }

  end(): void {
    this.#letGo()
    this.#listening.abort()
    this.#hold(undefined)
  }

  #start({ touches, target }: TouchEvent): void {
    this.#letGo()
    const [touch] = touches
    // On the field itself iOS has its own menu.
    if (!touch || touches.length > 1 || document.activeElement !== this.#field || target === this.#field) return
    this.#finger = { x: touch.clientX, y: touch.clientY, strayed: false }
    this.#timer = window.setTimeout(() => this.#select(touch.clientX, touch.clientY), HOLD_MS)
  }

  #move(event: TouchEvent): void {
    const [touch] = event.touches
    if (!touch || !this.#finger) return
    if (this.#word) {
      event.preventDefault()
      this.#extend(this.#word, touch.clientX, touch.clientY)
    } else if (Math.hypot(touch.clientX - this.#finger.x, touch.clientY - this.#finger.y) > STRAY_PX) {
      this.#finger.strayed = true
      clearTimeout(this.#timer)
    }
  }

  #end(event: TouchEvent): void {
    const isTap = this.#finger && !this.#finger.strayed && !this.#word
    // The click after it would take the focus from the field.
    if (this.#word || (isTap && this.#held)) event.preventDefault()
    if (isTap) this.release()
    this.#letGo()
  }

  #letGo(): void {
    clearTimeout(this.#timer)
    this.#finger = undefined
    this.#word = undefined
  }

  #select(x: number, y: number): void {
    const point = this.#pointAt(x, y)
    if (!point) return
    const before = document.createRange()
    before.selectNodeContents(point.row)
    before.setEnd(point.node, point.offset)
    const word = wordAt(point.row.textContent, before.toString().length)
    if (!word) return
    this.#word = document.createRange()
    this.#word.setStart(...textPoint(point.row, word.start, false))
    this.#word.setEnd(...textPoint(point.row, word.end, true))
    this.#extend(this.#word, x, y)
  }

  /** From the word to the finger, whichever way that is. The word stays in it. */
  #extend(word: Range, x: number, y: number): void {
    const point = this.#pointAt(x, y)
    // What was printed meanwhile may have taken the word's line.
    if (!point || !word.startContainer.isConnected || !word.endContainer.isConnected) return
    const side = word.comparePoint(point.node, point.offset)
    const [from, to] = [
      [word.startContainer, word.startOffset],
      [word.endContainer, word.endOffset],
    ] as const
    const finger = [point.node, point.offset] as const
    if (side < 0) document.getSelection()?.setBaseAndExtent(...to, ...finger)
    else document.getSelection()?.setBaseAndExtent(...from, ...(side > 0 ? finger : to))
    this.#update()
  }

  #pointAt(x: number, y: number): { row: Element; node: Node; offset: number } | undefined {
    const at = document.caretRangeFromPoint(x, y)
    if (!at || !this.#element.contains(at.startContainer)) return
    const { startContainer: node, startOffset: offset } = at
    const row = (node instanceof Element ? node : node.parentElement)?.closest(".term-row")
    return row ? { row, node, offset } : undefined
  }

  /** The terminal moves the selection with its text as it prints, and drops it once that is overwritten. */
  #update(): void {
    const selection = document.getSelection()
    const isHeld =
      document.activeElement === this.#field &&
      selection?.isCollapsed === false &&
      this.#element.contains(selection.anchorNode)
    this.#hold(isHeld ? selection.getRangeAt(0) : undefined)
  }

  #hold(range: Range | undefined): void {
    if (range) CSS.highlights.set(HIGHLIGHT, new Highlight(range))
    else if (this.#held) CSS.highlights.delete(HIGHLIGHT)
    this.#held = !!range
  }
}

/** Where in the text nodes of a row the character is. Between two of them: at the end of the first, or not. */
function textPoint(row: Element, offset: number, isEnd: boolean): [Node, number] {
  const texts = document.createTreeWalker(row, NodeFilter.SHOW_TEXT)
  let left = offset
  for (let node = texts.nextNode(); node; node = texts.nextNode()) {
    const { length } = node.textContent ?? ""
    if (left < length || (isEnd && left === length)) return [node, left]
    left -= length
  }
  return [row, row.childNodes.length]
}
