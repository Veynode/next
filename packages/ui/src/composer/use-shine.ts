import { type RefObject, useLayoutEffect } from "react"

/** What decides where a word is in a field. */
const COPIED = ["font", "letterSpacing", "wordSpacing", "tabSize", "padding", "direction", "textAlign"] as const

/** Where these words are in the field, from its corner: one box for each line they are on. */
function placesOf(words: RegExp, field: HTMLTextAreaElement): DOMRect[] {
  const found = [...field.value.matchAll(words)]
  if (found.length === 0) return []
  // A field does not say where its words are, so they are set once more, out of sight.
  const copy = document.createElement("div")
  const look = getComputedStyle(field)
  for (const name of COPIED) copy.style[name] = look[name]
  Object.assign(copy.style, {
    position: "fixed",
    top: "0",
    left: "0",
    visibility: "hidden",
    boxSizing: "border-box",
    width: `${field.clientWidth}px`,
    whiteSpace: "pre-wrap",
    overflowWrap: "break-word",
  })
  const text = document.createTextNode(field.value)
  copy.append(text)
  document.body.append(copy)
  const corner = copy.getBoundingClientRect()
  const places = found.flatMap(({ 0: word, index }) => {
    const range = document.createRange()
    range.setStart(text, index)
    range.setEnd(text, index + word.length)
    return Array.from(
      range.getClientRects(),
      ({ x, y, width, height }) => new DOMRect(x - corner.x, y - corner.y, width, height),
    )
  })
  copy.remove()
  return places
}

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
      const places = field.scrollHeight > field.clientHeight ? [] : placesOf(words, field)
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
