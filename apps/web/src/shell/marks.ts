import { folded } from "@veynode/protocol/search"

// oxlint-disable-next-line no-control-regex -- all that is as long when it is folded
const ASCII = /^[\0-\x7f]*$/

/** A letter with what makes one of it: marks, also those of Japanese, and the parts of a Korean one. */
const LETTERS = /(?:(?:[\u1100-\u1112][\u1161-\u1175]|[\uac00-\ud7a3])[\u11a8-\u11c2]?|[^])\p{M}*/gu

/** Where these words stand in a text, first to last, as `wordsIn` gives them. What lies over each other is one place. */
export function placesIn(text: string, words: string[]): [from: number, to: number][] {
  let low = ""
  /** For each letter of the folded text, where the one it is from begins and ends. */
  const from: number[] = []
  const to: number[] = []
  if (ASCII.test(text)) low = text.toLowerCase()
  else {
    let at = 0
    for (const [letter] of text.matchAll(LETTERS)) {
      const now = folded(letter)
      const end = at + letter.length
      for (let i = 0; i < now.length; i++) {
        from.push(at)
        to.push(end)
      }
      low += now
      at = end
    }
  }
  const found: [number, number][] = []
  for (const word of words.filter(Boolean))
    for (let i = low.indexOf(word); i >= 0; i = low.indexOf(word, i + word.length)) {
      const last = i + word.length - 1
      found.push([from[i] ?? i, to[last] ?? last + 1])
    }
  found.sort((a, b) => a[0] - b[0])
  const places: typeof found = []
  for (const place of found) {
    const last = places.at(-1)
    if (last && place[0] < last[1]) last[1] = Math.max(last[1], place[1])
    else places.push(place)
  }
  return places
}

/** Not what is read: buttons, and what is only drawn. */
const SKIPPED = 'button, svg, style, script, [aria-hidden="true"], [hidden]'
/** In one row. More are not told apart anyway. */
export const MOST = 1000

/** Where these words stand in what is drawn. One may go on from an element to the next, but not to another paragraph. */
export function rangesIn(root: Element, words: string[]): Range[] {
  if (words.length === 0) return []
  /** What looks the same is laid out the same: there are thousands of them in a long program. */
  const inline = new Map<string, boolean>()
  const isInline = (el: Element) => {
    const look = `${el.tagName} ${el.getAttribute("class") ?? ""} ${el.getAttribute("data-slot") ?? ""}`
    const known = inline.get(look)
    if (known !== undefined) return known
    const is = getComputedStyle(el).display === "inline"
    inline.set(look, is)
    return is
  }
  const blockOf = (el: Element): Element =>
    el !== root && el.parentElement && isInline(el) ? blockOf(el.parentElement) : el

  const ranges: Range[] = []
  let block: Element | undefined
  let text = ""
  let parts: { node: Text; from: number }[] = []
  const end = () => {
    let part = 0
    /** A place between two nodes is the end of the one or the start of the other. */
    const pointAt = (index: number, isEnd: boolean) => {
      while (part + 1 < parts.length && (isEnd ? parts[part + 1]!.from < index : parts[part + 1]!.from <= index)) part++
      return [parts[part]!.node, index - parts[part]!.from] as const
    }
    for (const [from, to] of placesIn(text, words)) {
      if (ranges.length >= MOST) break
      const range = document.createRange()
      range.setStart(...pointAt(from, false))
      range.setEnd(...pointAt(to, true))
      ranges.push(range)
    }
    text = ""
    parts = []
  }
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, (node) => {
    if (!(node instanceof Element)) return NodeFilter.FILTER_ACCEPT
    if (node.matches(SKIPPED)) return NodeFilter.FILTER_REJECT
    return node.tagName === "BR" ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP
  })
  while (walker.nextNode() && ranges.length < MOST) {
    const node = walker.currentNode
    if (!(node instanceof Text)) {
      end()
      continue
    }
    if (!node.data) continue
    const now = blockOf(node.parentElement!)
    if (now !== block) end()
    block = now
    parts.push({ node, from: text.length })
    // Where a paragraph goes on in another line of its source, a space is seen.
    text += node.parentElement!.closest("pre") ? node.data : node.data.replaceAll("\n", " ")
  }
  end()
  return ranges
}

/** Drawn by `::highlight()` in the styles of @veynode/ui: the page itself stays as it is. */
const NAMES = { usual: "found", now: "found-now" }

/** One for the whole page, as there may be marks in several of its parts. Undefined where the browser has none. */
function highlight(isNow: boolean): Highlight | undefined {
  if (typeof Highlight === "undefined" || !("highlights" in CSS)) return undefined
  const name = isNow ? NAMES.now : NAMES.usual
  const known = CSS.highlights.get(name)
  if (known) return known
  const made = new Highlight()
  CSS.highlights.set(name, made)
  return made
}

/** Whether it is the present row, or only that one of the places in it. */
type Now = boolean | number

type Marking = {
  /** Where the words stand in a row, first to last. */
  rangesOf: (row: Element) => Range[]
  /** `nowIn` says something else. */
  renew: () => void
  stop: () => void
}

const isNow = (now: Now, index: number) => now === true || now === index

/**
 * Marks these words in all that is in `box` and fits `rows` (a selector), and keeps that right as rows come, go and
 * change. What is present by `nowIn` is stronger. `onDrawn`: something in them is another now.
 */
export function markWords(
  box: Element,
  rows: string,
  words: string[],
  nowIn: (row: Element) => Now,
  onDrawn?: () => void,
): Marking {
  const marked = new Map<Element, { ranges: Range[]; now: Now }>()
  const clear = (row: Element) => {
    const last = marked.get(row)
    if (!last) return
    for (const [i, range] of last.ranges.entries()) highlight(isNow(last.now, i))?.delete(range)
    marked.delete(row)
  }
  const put = (row: Element, ranges: Range[]) => {
    clear(row)
    const now = nowIn(row)
    marked.set(row, { ranges, now })
    for (const [i, range] of ranges.entries()) highlight(isNow(now, i))?.add(range)
  }
  const mark = (row: Element) => put(row, rangesIn(row, words))
  const renew = () => {
    for (const [row, { ranges, now }] of marked) if (nowIn(row) !== now) put(row, ranges)
  }

  const watch = new MutationObserver((records) => {
    const changed = new Set<Element>()
    for (const { target, addedNodes } of records) {
      const row = (target instanceof Element ? target : target.parentElement)?.closest(rows)
      if (row) changed.add(row)
      else
        for (const node of addedNodes) {
          if (!(node instanceof Element)) continue
          if (node.matches(rows)) changed.add(node)
          for (const one of node.querySelectorAll(rows)) changed.add(one)
        }
    }
    for (const row of marked.keys()) if (!box.contains(row)) clear(row)
    let some = false
    for (const row of changed) {
      if (!box.contains(row)) continue
      some = true
      mark(row)
    }
    if (some) onDrawn?.()
  })
  watch.observe(box, { childList: true, characterData: true, subtree: true })
  for (const row of box.querySelectorAll(rows)) mark(row)
  return {
    rangesOf: (row) => marked.get(row)?.ranges ?? [],
    renew,
    stop: () => {
      watch.disconnect()
      for (const row of marked.keys()) clear(row)
    },
  }
}
