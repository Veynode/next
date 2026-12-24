import { type RefObject, useLayoutEffect } from "react"

import { placesOf } from "./places"

/**
 * Lets words in the field shine as `Shine` does. The field draws them itself: all its words are cut out of its ground,
 * which is as dark as they are, and under those has the colours. So the caret, what is selected and what an input method
 * writes stay the browser's. A field that scrolls has none of it: Chrome and Safari cut the words out in different places
 * then, and each is wrong in the other's way.
 */
export function useShine(editor: RefObject<HTMLTextAreaElement | null>, text: string, words: RegExp | undefined) {
  useLayoutEffect(() => {
    const field = editor.current
    if (!field || !words || text.search(words) < 0) return
    const { style } = field
    const clear = () => {
      field.removeAttribute("data-shines")
      style.backgroundImage = style.backgroundSize = style.backgroundPosition = ""
    }
    const draw = () => {
      const found = field.scrollHeight > field.clientHeight ? [] : [...field.value.matchAll(words)]
      const spans = found.map(({ 0: word, index }) => ({ from: index, to: index + word.length }))
      const places = placesOf(spans, field).flat()
      if (places.length === 0) return clear()
      const each = (one: (place: DOMRect) => string, ground: string) => [...places.map(one), ground].join(", ")
      style.backgroundImage = each(() => "var(--shine)", "linear-gradient(var(--foreground), var(--foreground))")
      style.backgroundSize = each(({ width, height }) => `${width}px ${height}px`, "100% 100%")
      style.backgroundPosition = each(({ x, y }) => `${x}px ${y}px`, "0 0")
      field.setAttribute("data-shines", "")
    }
    draw()
    // It gets another width, or grows after this.
    const observer = new ResizeObserver(draw)
    observer.observe(field)
    return () => {
      observer.disconnect()
      clear()
    }
  }, [editor, text, words])
}
