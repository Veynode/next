import { bringPlace, uncovered, useGoTo } from "@veynode/chat"
import { folded } from "@veynode/protocol/search"
import { DRAWN_AHEAD, type VirtualListHandle } from "@veynode/virtual-list"
import { type RefObject, useEffect, useEffectEvent, useMemo, useRef, useState } from "react"

import { FindBar } from "../../../shell/FindBar"
import { markWords, MOST, rangesIn } from "../../../shell/marks"
import { stepFrom } from "../chat/find-steps"
import { firstFrom, linesOf, placesInFile } from "./places"

/** Until the person has stopped typing. */
const TYPING_MS = 150
const LINES = `[data-slot="code-text"]:not(${DRAWN_AHEAD})`
const PROSE = '[data-slot="file-prose"]'

const lineOf = (el: Element) => Number(el.closest<HTMLElement>("[data-no]")?.dataset.no)

/** The first one from there on, or else from the start of the view, and else the first of all. */
function nextIn(ranges: Range[], top: number, from?: Range): number {
  const next = ranges.findIndex((range) =>
    from ? range.compareBoundaryPoints(Range.START_TO_START, from) >= 0 : range.getBoundingClientRect().bottom > top,
  )
  return Math.max(next, 0)
}

type FindInFileProps = {
  file: string
  /** Line by line, of which only those near the view are in the page. Else it is Markdown, all of it drawn. */
  showsLines: boolean
  /** What scrolls. */
  area: RefObject<HTMLElement | null>
  list: RefObject<VirtualListHandle | null>
  asked: number
  onClose: () => void
}

/** Looks for these very letters in a file. In lines it goes by the text, and in Markdown by what is drawn of it. */
export function FindInFile({ file, showsLines, area, list, asked, onClose }: FindInFileProps) {
  const [text, setText] = useState("")
  const [settled, setSettled] = useState("")
  useEffect(() => {
    const timer = setTimeout(() => setSettled(text), TYPING_MS)
    return () => clearTimeout(timer)
  }, [text])
  const sought = folded(settled)
  const inLines = useMemo(
    () => (showsLines ? placesInFile(linesOf(file), sought) : undefined),
    [showsLines, file, sought],
  )
  /** How many there are in what is drawn of Markdown. */
  const [drawn, setDrawn] = useState(0)
  const count = inLines?.places.length ?? drawn
  const [chosen, setChosen] = useState(0)
  // The file may have changed.
  const at = Math.min(chosen, count - 1)

  const marking = useRef<ReturnType<typeof markWords>>(undefined)
  const inProse = () => {
    const prose = area.current?.querySelector(PROSE)
    return (prose && marking.current?.rangesOf(prose)) ?? []
  }
  const nowIn = useEffectEvent((row: Element) => {
    if (!inLines) return at
    const place = inLines.places[at]
    return place?.line === lineOf(row) && place.nth
  })
  const going = useGoTo({ area, list, align: "center" })
  /** Where it was last. With other letters it goes on from there. */
  const last = useRef<{ line: number; from: number } | Range>(undefined)
  const goTo = (index: number) => {
    setChosen(index)
    const place = inLines?.places[index]
    if (place) {
      last.current = place
      going.go(String(place.line), (row) => {
        const words = row.querySelector(LINES)
        return words ? rangesIn(words, [sought])[place.nth] : undefined
      })
      return
    }
    const range = inProse()[index]
    if (!range || !area.current) return
    last.current = range
    bringPlace(area.current, range)
  }

  /** At the place it was at, if that is still in view, or else at the start of what the reader sees. */
  const begin = useEffectEvent(() => {
    if (!area.current) return
    const { top, bottom } = uncovered(area.current)
    const isSeen = (el: Element | Range) => {
      const box = el.getBoundingClientRect()
      return box.bottom > top && box.top < bottom
    }
    const before = last.current
    if (inLines) {
      const seen = [...area.current.querySelectorAll(LINES)].filter(isSeen)
      const isThere = before && "line" in before && seen.some((row) => lineOf(row) === before.line)
      if (inLines.places.length > 0)
        goTo(firstFrom(inLines.places, isThere ? before : { line: seen[0] ? lineOf(seen[0]) : 1, from: 0 }))
      return
    }
    const ranges = inProse()
    setDrawn(ranges.length)
    goTo(nextIn(ranges, top, before instanceof Range && isSeen(before) ? before : undefined))
  })
  // Lines that came or went above it have moved it.
  const changed = useEffectEvent(() => {
    const before = last.current
    if (inLines && before && "line" in before) setChosen(firstFrom(inLines.places, before))
  })
  useEffect(() => changed(), [inLines])
  /** The file as it was when these letters were typed. */
  const typedIn = useRef(file)
  const drawnAnew = useEffectEvent(() => {
    if (inLines || !area.current) return
    // It is drawn a moment after the letters were typed.
    if (drawn === 0 && file === typedIn.current) return begin()
    // It has changed by itself, and the reader stays where they are.
    const ranges = inProse()
    const before = last.current
    const isThere = before instanceof Range && before.startContainer.isConnected && !before.collapsed
    // The same ones, only drawn anew, as when code gets its colours.
    const isSame = !isThere && ranges.length === drawn
    const next = isSame ? Math.max(at, 0) : nextIn(ranges, uncovered(area.current).top, isThere ? before : undefined)
    setDrawn(ranges.length)
    setChosen(next)
    last.current = ranges[next]
  })
  const typed = useEffectEvent(() => {
    typedIn.current = file
  })
  useEffect(() => {
    if (!area.current || !sought) return
    typed()
    const marks = markWords(
      area.current,
      showsLines ? LINES : PROSE,
      [sought],
      (row) => nowIn(row),
      () => drawnAnew(),
    )
    marking.current = marks
    begin()
    return () => marks.stop()
  }, [area, showsLines, sought])
  useEffect(() => marking.current?.renew(), [at, inLines])

  return (
    <FindBar
      label="Find in file"
      text={text}
      onText={setText}
      found={sought ? { count, at: at + 1, more: inLines?.more ?? count >= MOST } : undefined}
      onStep={(by) => {
        if (settled !== text) setSettled(text)
        else if (count > 0) goTo(stepFrom(count, at, by))
      }}
      onClose={onClose}
      asked={asked}
    />
  )
}
