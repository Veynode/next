import { type RefObject, useCallback, useLayoutEffect, useMemo, useRef, useState } from "react"

/** What decides where a line breaks. In px; `letter` is the widest of ASCII; in code all are as wide. */
type Measure = { room: number; letter: number; height: number }

const SAMPLE = "W".repeat(20)

/** A line with nothing in it but this text, as `CodeLine` has it. */
function lineOf(text: string): { line: HTMLElement; box: HTMLElement } {
  const line = document.createElement("div")
  line.dataset.slot = "code-line"
  const box = document.createElement("span")
  box.dataset.slot = "code-text"
  const words = document.createElement("span")
  words.textContent = text || "\u200b"
  box.append(words)
  line.append(document.createElement("span"), box)
  return { line, box }
}

/** Has the browser lay lines out where nobody sees them, and reads that at once. */
function laidOut<T>(among: HTMLElement, lines: HTMLElement[], read: () => T): T {
  const host = document.createElement("div")
  host.style.cssText = "position:absolute;inset-inline:0;top:0;height:0;overflow:hidden;visibility:hidden"
  host.append(...lines)
  among.append(host)
  const found = read()
  host.remove()
  return found
}

function measure(among: HTMLElement): Measure | undefined {
  const { line, box } = lineOf(SAMPLE)
  return laidOut(among, [line], () => {
    const room = box.getBoundingClientRect().width
    const letter = box.firstElementChild!.getBoundingClientRect().width / SAMPLE.length
    // Out of sight it has no width.
    return room > 0 && letter > 0 ? { room, letter, height: line.getBoundingClientRect().height } : undefined
  })
}

const NARROW = /^[ -~\t]*$/
/** Tabs count as the four letters that they are at most. */
const lengthOf = (line: string) => (line.includes("\t") ? line.replaceAll("\t", "    ").length : line.length)

/**
 * Where each line of a text begins, in px, and where the last one ends. Most lines are as high as one: of the others
 * only the browser knows where they break, and is asked once for each. `ready`: before that it is a guess. `among`:
 * what the lines are drawn in.
 */
export function useLinePlaces(lines: readonly string[], among: RefObject<HTMLElement | null>) {
  const [by, setBy] = useState<Measure>()
  /** The heights of the lines that break, for one width. */
  const known = useRef(new Map<string, number>())
  const [asked, setAsked] = useState(0)

  const { places, unknown } = useMemo(() => {
    // It is what `known` has that is another one then.
    void asked
    const places = new Float64Array(lines.length + 1)
    const unknown = new Set<string>()
    const height = by?.height ?? 20
    for (const [i, line] of lines.entries()) {
      let own = height
      if (by && !(line.length * by.letter <= by.room && NARROW.test(line) && lengthOf(line) * by.letter <= by.room)) {
        const read = known.current.get(line)
        if (read === undefined) unknown.add(line)
        own = read ?? height * Math.ceil((line.length * by.letter) / by.room)
      }
      places[i + 1] = places[i]! + own
    }
    return { places, unknown }
  }, [lines, by, asked])

  const look = useCallback(() => {
    if (!among.current) return
    const now = measure(among.current)
    if (!now) return
    setBy((before) => {
      if (before && before.room === now.room && before.letter === now.letter && before.height === now.height)
        return before
      known.current = new Map()
      return now
    })
  }, [among])
  useLayoutEffect(() => {
    look()
    const observer = new ResizeObserver(look)
    if (among.current) observer.observe(among.current)
    // The letters of the page's own font may come later than its text.
    document.fonts?.addEventListener("loadingdone", look)
    return () => {
      observer.disconnect()
      document.fonts?.removeEventListener("loadingdone", look)
    }
  }, [among, look])

  useLayoutEffect(() => {
    if (unknown.size === 0 || !among.current) return
    const texts = [...unknown]
    const drawn = texts.map((text) => lineOf(text).line)
    const heights = laidOut(among.current, drawn, () => drawn.map((line) => line.getBoundingClientRect().height))
    // While it is hidden nothing has a height.
    if (heights.includes(0)) return
    for (const [i, text] of texts.entries()) known.current.set(text, heights[i]!)
    setAsked((count) => count + 1)
  }, [unknown, among])

  return { places, ready: by !== undefined && unknown.size === 0 }
}

/** The line that is there, from 0: the last one that begins before it. */
export function lineAt(places: Float64Array, px: number): number {
  let from = 0
  let to = places.length - 2
  while (from < to) {
    const middle = (from + to + 1) >> 1
    if (places[middle]! <= px) from = middle
    else to = middle - 1
  }
  return Math.max(0, from)
}
