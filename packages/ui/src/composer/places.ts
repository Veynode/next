/** What decides where a word is in a field. */
const COPIED = ["font", "letterSpacing", "wordSpacing", "tabSize", "padding", "direction", "textAlign"] as const

export type Span = { from: number; to: number }

/** Where these parts of its words are in the field, from its corner: a box for each line that one is on. */
export function placesOf(spans: Span[], field: HTMLTextAreaElement): DOMRect[][] {
  if (spans.length === 0) return []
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
  const places = spans.map(({ from, to }) => {
    const range = document.createRange()
    range.setStart(text, Math.min(from, text.length))
    range.setEnd(text, Math.min(to, text.length))
    return Array.from(
      range.getClientRects(),
      ({ x, y, width, height }) => new DOMRect(x - corner.x, y - corner.y, width, height),
    )
  })
  copy.remove()
  return places
}
