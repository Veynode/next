import { useLayoutEffect, useRef, useState, type RefObject } from "react"

import { transitions } from "../motion"

const ONE_LINE = 37
/** Of the words, without the field's padding. */
const MOST = 148
/** A few pictures, in milliseconds. */
const CARET_LATE = 60

/** How wide the words would be on one line, in the editor's own font. */
function lineWidth(words: HTMLTextAreaElement) {
  const ctx = document.createElement("canvas").getContext("2d")
  if (!ctx) return Number.POSITIVE_INFINITY
  ctx.font = getComputedStyle(words).font
  return ctx.measureText(words.value).width
}

/** iOS draws the caret itself, and not always where the words are: it is gone for so many milliseconds. */
const hideCaret = (words: HTMLTextAreaElement, duration: number) =>
  words.animate({ caretColor: ["transparent", "transparent"] }, duration)

/**
 * Whether the composer is "stacked": the words on a row of their own, the buttons on a second
 * row. The rule: stack once the words wrap or hold a new line; go back only when they are
 * shorter than when it stacked and fit the pill again.
 * The textarea also grows with its words here, up to ten lines. The movement between the two
 * shapes is Motion's layout animation, in the Composer.
 */
export function useComposerStacked(editor: RefObject<HTMLTextAreaElement | null>, text: string) {
  const [stacked, setStacked] = useState(false)
  const pillWidth = useRef(0)
  const stackedAt = useRef(0)
  // A window that is resized or a phone that is turned wraps the words anew.
  const [width, setWidth] = useState(0)
  useLayoutEffect(() => {
    const words = editor.current
    if (!words) return
    const observer = new ResizeObserver(() => setWidth(words.clientWidth))
    observer.observe(words)
    return () => observer.disconnect()
  }, [editor])

  useLayoutEffect(() => {
    const words = editor.current
    if (!words) return
    const { height } = words.style
    words.style.height = "auto"
    const written = words.value
    let next = stacked
    if (!stacked) {
      pillWidth.current = words.clientWidth
      next = written !== "" && (text.includes("\n") || words.scrollHeight > ONE_LINE)
      if (next) stackedAt.current = written.length
    } else if (!written) {
      next = false
    } else if (written.length < stackedAt.current && !text.includes("\n")) {
      next = lineWidth(words) >= pillWidth.current - 28
    }
    if (next !== stacked) {
      words.style.height = height // the move to the other shape starts from this one as it is seen
      hideCaret(words, transitions.morph.duration * 1000) // it would be where the words will be, or were
      setStacked(next)
      return
    }
    const { paddingTop, paddingBottom } = getComputedStyle(words)
    const most = MOST + parseFloat(paddingTop) + parseFloat(paddingBottom)
    const now = Math.min(words.scrollHeight, most)
    words.style.height = `${now}px`
    // With a line gone, a caret that comes to stand after a character gets there a picture or more late.
    if (now < parseFloat(height) && written[words.selectionStart - 1] !== "\n") hideCaret(words, CARET_LATE)
  }, [editor, text, stacked, width])

  return stacked
}
