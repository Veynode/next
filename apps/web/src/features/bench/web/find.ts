/** `at`: which of them is shown, from 1. */
export type Found = { count: number; at: number }

/**
 * Runs in the page: marks where a text stands in it, and brings one of these places to where it is seen. `step`: 0 the
 * first one from here, 1 the next, -1 the one before. Without a text the marks go.
 */
export function findIn(text: string, step: number): Found {
  const world = globalThis as unknown as { veynodeFind?: { text: string; at: number; style: CSSStyleSheet } }
  const NAMES = ["veynode-find", "veynode-find-now"] as const
  const last = world.veynodeFind
  for (const name of NAMES) CSS.highlights.delete(name)
  const leave = () => {
    if (last) document.adoptedStyleSheets = document.adoptedStyleSheets.filter((one) => one !== last.style)
    delete world.veynodeFind
    return { count: 0, at: 0 }
  }
  if (!text.trim() || !document.body) return leave()

  // Words may go on from one element to the next, but not from one paragraph to another.
  const blocks = new Map<Element, Element>()
  const blockOf = (element: Element): Element => {
    const known = blocks.get(element)
    if (known) return known
    const isInline = getComputedStyle(element).display.startsWith("inline") && element.parentElement
    const block = isInline ? blockOf(element.parentElement!) : element
    blocks.set(element, block)
    return block
  }
  const parts: { node: Text; from: number }[] = []
  let all = ""
  let before: Element | undefined
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
  for (let node = walker.nextNode() as Text | null; node; node = walker.nextNode() as Text | null) {
    const parent = node.parentElement
    if (!parent || !node.data || /^(SCRIPT|STYLE|NOSCRIPT|TEMPLATE)$/.test(parent.tagName)) continue
    if (!parent.checkVisibility({ visibilityProperty: true })) continue
    const block = blockOf(parent)
    if (before && block !== before) all += "\n\n"
    before = block
    parts.push({ node, from: all.length })
    all += node.data
  }
  const words = text.trim().split(/\s+/)
  const wanted = new RegExp(
    words.map((word) => word.replaceAll(/[\\^$.*+?()[\]{}|/-]/g, "\\$&")).join("[ \\t\\n]+?"),
    "giu",
  )
  const placeOf = (index: number, isEnd: boolean) => {
    let [low, high] = [0, parts.length - 1]
    while (low < high) {
      const middle = Math.ceil((low + high) / 2)
      if (parts[middle]!.from < index || (!isEnd && parts[middle]!.from === index)) low = middle
      else high = middle - 1
    }
    const { node, from } = parts[low]!
    return [node, Math.min(node.length, index - from)] as const
  }
  const ranges: Range[] = []
  for (const { index, 0: said } of all.matchAll(wanted)) {
    if (/\n\n/.test(said) && !/\n\n/.test(text)) continue
    const range = document.createRange()
    range.setStart(...placeOf(index, false))
    range.setEnd(...placeOf(index + said.length, true))
    ranges.push(range)
    if (ranges.length >= 1000) break
  }
  if (ranges.length === 0) return leave()
  const style = last?.style ?? new CSSStyleSheet()
  if (!last) {
    style.replaceSync(
      `::highlight(${NAMES[0]}) { background: #ffe58a; color: #000 } ::highlight(${NAMES[1]}) { background: #ff9632; color: #000 }`,
    )
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, style]
  }
  const first = Math.max(
    0,
    ranges.findIndex((range) => range.getBoundingClientRect().bottom > 0),
  )
  const isSame = last?.text === text
  const at = isSame ? (last.at + step + ranges.length) % ranges.length : first
  world.veynodeFind = { text, at, style }
  const now = ranges[at]!
  CSS.highlights.set(NAMES[0], new Highlight(...ranges.filter((range) => range !== now)))
  CSS.highlights.set(NAMES[1], new Highlight(now))
  const { top, bottom, left, right } = now.getBoundingClientRect()
  if (top < 0 || left < 0 || bottom > innerHeight || right > innerWidth)
    now.startContainer.parentElement?.scrollIntoView({ block: "center", inline: "nearest" })
  return { count: ranges.length, at: at + 1 }
}
