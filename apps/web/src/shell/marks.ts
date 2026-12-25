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

type Point = readonly [node: Text, offset: number]
function rangeOf(start: Point, end: Point): Range {
  const range = document.createRange()
  range.setStart(...start)
  range.setEnd(...end)
  return range
}

/** Not what is read: buttons, and what is only drawn. */
const SKIPPED = 'button, svg, style, script, [aria-hidden="true"], [hidden]'
/** In one row. More are not told apart anyway. */
export const MOST = 1000

/**
 * Where these words stand in what is drawn. One may go on from an element to the next, but not to another paragraph.
 * `last`: what was found there before. Of these the same ones are given again where nothing has changed.
 */
export function rangesIn(root: Element, words: string[], last: Range[] = []): Range[] {
  if (words.length === 0) return []
  const before = new Map<Node, Range[]>()
  for (const range of last) before.set(range.startContainer, [...(before.get(range.startContainer) ?? []), range])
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
      const [start, startOffset] = pointAt(from, false)
      const [end, endOffset] = pointAt(to, true)
      const same = before
        .get(start)
        ?.find((one) => one.startOffset === startOffset && one.endContainer === end && one.endOffset === endOffset)
      ranges.push(same ?? rangeOf([start, startOffset], [end, endOffset]))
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

/** The links that lead to an address with one of these words in it, of what `rangesIn` goes through. */
function linksIn(root: Element, words: string[], last: Range[] = []): Range[] {
  const links = [...root.querySelectorAll("a[href]")].filter((link) => {
    // The browser's own way of writing it has other letters than the text.
    const address = folded(readable(link.getAttribute("href")!))
    return link.textContent && !link.closest(SKIPPED) && words.some((word) => address.includes(word))
  })
  return links.slice(0, MOST).map((link) => {
    const same = last.find(({ startContainer, endContainer }) => startContainer === link && endContainer === link)
    if (same) return same
    const range = document.createRange()
    range.selectNodeContents(link)
    return range
  })
}

function readable(address: string): string {
  try {
    return decodeURI(address)
  } catch {
    return address
  }
}

/** The same as `rangesIn`, of a message: it may have been found for where a link leads, and then that is its place. */
export function placesOrLinks(row: Element, words: string[], last: Range[] = []): Range[] {
  const ranges = rangesIn(row, words, last)
  return ranges.length > 0 ? ranges : linksIn(row, words, last)
}

/** The least part of a row that all of these are in, and that has its words for itself. */
function partWith(row: Element, changed: Set<Element>): Element {
  let part: Element | undefined
  for (const one of changed) {
    part ??= one
    while (part !== row && !part.contains(one)) part = part.parentElement!
  }
  while (part && part !== row && getComputedStyle(part).display === "inline") part = part.parentElement!
  return part ?? row
}

/** The same as `rangesIn`, of a row in which only this part is another now. A long answer changes with every word. */
function rangesAgain(row: Element, part: Element, words: string[], last: Range[]): Range[] {
  const skipped = part.closest(SKIPPED)
  // Of so many some were left out, and there may be room for them now.
  if (part === row || last.length >= MOST || (skipped && row.contains(skipped))) return rangesIn(row, words, last)
  const others = last.filter(
    ({ startContainer: at, collapsed }) => !collapsed && !part.contains(at) && row.contains(at),
  )
  const isAfter = ({ startContainer: at }: Range) => part.compareDocumentPosition(at) & Node.DOCUMENT_POSITION_FOLLOWING
  const after = others.findIndex(isAfter)
  return others.toSpliced(after < 0 ? others.length : after, 0, ...rangesIn(part, words, last)).slice(0, MOST)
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

/** Of a row with more marks than this only those near the view are drawn: the browser goes through all with each word. */
const FEW = 100
/** So many views above and below what is seen are near. */
const NEAR = 2
/** They are looked for again so soon after a scroll, or after what came. */
const SCROLLED_MS = 100
const CHANGED_MS = 500

type Marked = {
  ranges: Range[]
  now: Now
  /** Those that are not drawn. */
  far: Set<Range>
  /** Those that are, and whether as a present one. */
  drawn: Map<Range, boolean>
}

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
 * change. What is present by `nowIn` is stronger. `onDrawn`: something in them is another now. `orLinks`: as
 * `placesOrLinks` does.
 */
export function markWords(
  box: Element,
  rows: string,
  words: string[],
  nowIn: (row: Element) => Now,
  onDrawn?: () => void,
  orLinks = false,
): Marking {
  const marked = new Map<Element, Marked>()
  /** Only what is another now, as the browser paints all of them anew then. */
  const draw = (one: Marked) => {
    const before = one.drawn
    one.drawn = new Map(
      one.ranges.flatMap((range, i) => (one.far.has(range) ? [] : [[range, isNow(one.now, i)] as const])),
    )
    for (const [range, is] of before) if (one.drawn.get(range) !== is) highlight(is)?.delete(range)
    for (const [range, is] of one.drawn) if (before.get(range) !== is) highlight(is)?.add(range)
  }
  const clear = (row: Element) => {
    for (const [range, is] of marked.get(row)?.drawn ?? []) highlight(is)?.delete(range)
    marked.delete(row)
    sizes.unobserve(row)
  }
  const mark = (row: Element, changed?: Set<Element>) => {
    const last = marked.get(row)?.ranges
    const isPart = last && changed?.size
    let ranges = isPart ? rangesAgain(row, partWith(row, changed), words, last) : rangesIn(row, words, last)
    if (orLinks && ranges.length === 0) ranges = linksIn(row, words, last)
    const one = marked.get(row) ?? { ranges, now: false, far: new Set(), drawn: new Map() }
    marked.set(row, Object.assign(one, { ranges, now: nowIn(row) }))
    if (ranges.length > FEW && !(last && last.length > FEW)) sizes.observe(row)
    draw(one)
  }
  const renew = () => {
    for (const [row, one] of marked) {
      const now = nowIn(row)
      if (now === one.now) continue
      one.now = now
      draw(one)
    }
  }

  let timer = 0
  let lookedAt = Number.NEGATIVE_INFINITY
  const look = () => {
    clearTimeout(timer)
    lookedAt = performance.now()
    for (const one of marked.values()) {
      if (one.ranges.length <= FEW && one.far.size === 0) continue
      const isFar = (range: Range) => {
        const { top, bottom } = range.getBoundingClientRect()
        return bottom < -NEAR * innerHeight || top > (1 + NEAR) * innerHeight
      }
      one.far = new Set(one.ranges.length > FEW ? one.ranges.filter(isFar) : [])
      draw(one)
    }
  }
  const lookWithin = (ms: number) => {
    clearTimeout(timer)
    timer = window.setTimeout(look, Math.max(0, lookedAt + ms - performance.now()))
  }
  // A panel that is made wider brings some near without a scroll.
  const sizes = new ResizeObserver(() => lookWithin(CHANGED_MS))
  const onScroll = () => (performance.now() - lookedAt > SCROLLED_MS ? look() : lookWithin(SCROLLED_MS))

  const watch = new MutationObserver((records) => {
    /** The rows, and what in them is another now. */
    const changed = new Map<Element, Set<Element>>()
    for (const { target, addedNodes } of records) {
      const el = target instanceof Element ? target : target.parentElement
      const row = el?.closest(rows)
      if (el && row) changed.set(row, (changed.get(row) ?? new Set()).add(el))
      else
        for (const node of addedNodes) {
          if (!(node instanceof Element)) continue
          for (const one of [node, ...node.querySelectorAll(rows)])
            if (one.matches(rows)) changed.set(one, new Set([one]))
        }
    }
    for (const row of marked.keys()) if (!box.contains(row)) clear(row)
    let some = false
    for (const [row, parts] of changed) {
      if (!box.contains(row)) continue
      some = true
      mark(row, parts)
    }
    if (!some) return
    lookWithin(CHANGED_MS)
    onDrawn?.()
  })
  watch.observe(box, { childList: true, characterData: true, subtree: true })
  for (const row of box.querySelectorAll(rows)) mark(row)
  look()
  box.addEventListener("scroll", onScroll, { passive: true, capture: true })
  return {
    rangesOf: (row) => marked.get(row)?.ranges ?? [],
    renew,
    stop: () => {
      watch.disconnect()
      sizes.disconnect()
      clearTimeout(timer)
      box.removeEventListener("scroll", onScroll, { capture: true })
      for (const row of marked.keys()) clear(row)
    },
  }
}
