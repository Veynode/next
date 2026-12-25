import { useIsMobile } from "@veynode/ui"
import { useLayoutEffect, useMemo, useRef, useState } from "react"

import { type Cell, columnName, CUT_NOTE, type Merge, type Sheet, widthsOf } from "./sheet"

import "./sheet.css"

/** In px, as a finger or a mouse needs them. */
const SIZES = {
  phone: { row: 36, letter: 9.5, numbers: 44 },
  wide: { row: 28, letter: 8.2, numbers: 48 },
}
/** Room beside the text of a cell. */
const BESIDE = 17
/** So much more than is seen is drawn, for a quick scroll. */
const AHEAD = 300

type Part = { top: number; bottom: number; left: number; right: number }

/** What is seen of the sheet, in steps: a scroll of a few px draws nothing. */
function usePart() {
  const area = useRef<HTMLDivElement>(null)
  const [part, setPart] = useState<Part>({ top: 0, bottom: 1200, left: 0, right: 1600 })
  const read = () => {
    const { scrollTop, scrollLeft, clientHeight, clientWidth } = area.current!
    const step = (px: number) => Math.floor(px / 100) * 100
    const next = {
      top: step(scrollTop) - AHEAD,
      bottom: step(scrollTop + clientHeight) + 100 + AHEAD,
      left: step(scrollLeft) - AHEAD,
      right: step(scrollLeft + clientWidth) + 100 + AHEAD,
    }
    setPart((now) =>
      now.top === next.top && now.bottom === next.bottom && now.left === next.left && now.right === next.right
        ? now
        : next,
    )
  }
  useLayoutEffect(() => {
    const sizes = new ResizeObserver(read)
    sizes.observe(area.current!)
    return () => sizes.disconnect()
  }, [])
  return { area, part, read }
}

/** A table to look through: only what is near the view is in the page. Its columns line up and its headings stay. */
export function SheetTable({ sheet }: { sheet: Sheet }) {
  const { rows, columns, merges, frozen, cut } = sheet
  const { row: height, letter, numbers } = useIsMobile() ? SIZES.phone : SIZES.wide
  const { area, part, read } = usePart()
  const [pressed, setPressed] = useState<{ row: number; column: number }>()
  /** Where each column begins, and where the last one ends. */
  const starts = useMemo(() => {
    const all = [0]
    for (const width of widthsOf(sheet)) all.push(all.at(-1)! + Math.round(width * letter) + BESIDE)
    return all
  }, [sheet, letter])
  /** The cells that are part of a larger one, which is drawn by itself. */
  const covered = useMemo(() => {
    const covered = new Set<string>()
    for (const merge of merges)
      for (let row = merge.row; row < merge.row + merge.rows; row++)
        for (let column = merge.column; column < merge.column + merge.columns; column++) covered.add(`${row}:${column}`)
    return covered
  }, [merges])

  const isSeen = (from: number, to: number) => to > part.left && from < part.right
  const seen = Array.from({ length: columns }, (_, column) => column).filter((column) =>
    isSeen(starts[column]!, starts[column + 1]!),
  )
  const first = Math.max(Math.floor(part.top / height), frozen)
  const last = Math.min(Math.ceil(part.bottom / height), rows.length)
  const drawn = Array.from({ length: Math.max(last - first, 0) }, (_, at) => first + at)

  const draw = (row: number, column: number, cell: Cell | undefined, top: number, merge?: Merge) => {
    const isPressed = pressed?.row === row && pressed.column === column
    return (
      <div
        key={`${row}:${column}`}
        role="gridcell"
        aria-colindex={column + 1}
        aria-selected={isPressed}
        data-slot="sheet-cell"
        data-number={cell?.isNumber}
        data-merged={merge && ""}
        style={{
          top,
          left: numbers + starts[column]!,
          width: starts[column + (merge?.columns ?? 1)]! - starts[column]!,
          height: height * (merge?.rows ?? 1),
        }}
        onClick={() => setPressed({ row, column })}
      >
        <span>{cell?.text}</span>
      </div>
    )
  }
  const drawRow = (row: number, top: number) => (
    <div key={row} role="row" aria-rowindex={row + 1} data-slot="sheet-row">
      {seen.map((column) => !covered.has(`${row}:${column}`) && draw(row, column, rows[row]?.[column], top))}
    </div>
  )
  /** Those that begin above the view reach into it. */
  const mergesIn = (from: number, to: number, isHead: boolean) =>
    merges
      .filter(
        ({ row, rows, column, columns }) =>
          row < frozen === isHead &&
          row < to &&
          row + rows > from &&
          isSeen(starts[column]!, starts[column + columns]!),
      )
      .map((merge) => draw(merge.row, merge.column, rows[merge.row]?.[merge.column], height * (merge.row + 1), merge))
  /** Beside the rows, whose numbers a screen reader has from them. */
  const numbersOf = (those: number[]) => (
    <div aria-hidden data-slot="sheet-numbers">
      {those.map((row) => (
        <div key={row} data-slot="sheet-number" style={{ top: height * (row + 1), height, width: numbers }}>
          {row >= 0 && row + 1}
        </div>
      ))}
    </div>
  )

  const cell = pressed && rows[pressed.row]?.[pressed.column]
  return (
    <div data-slot="sheet" className="flex min-h-0 flex-1 flex-col">
      {cut && <p className="flex-none bg-muted px-4 py-2 text-sm text-muted-foreground">{CUT_NOTE}</p>}
      <div data-slot="sheet-pressed" aria-live="polite">
        <b>{pressed ? columnName(pressed.column) + (pressed.row + 1) : ""}</b>
        <span data-hint={!pressed || undefined}>
          {pressed ? cell?.text : "Press a cell to read all of it"}
          {cell?.formula && cell.formula !== cell.text && <i>{cell.formula}</i>}
          {cell?.formula && cell.formula === cell.text && <i>The file has no result for this formula</i>}
        </span>
      </div>
      <div ref={area} role="grid" aria-rowcount={rows.length} data-slot="sheet-area" tabIndex={0} onScroll={read}>
        <div data-slot="sheet-all" style={{ width: numbers + starts.at(-1)!, height: height * (rows.length + 1) }}>
          <div data-slot="sheet-head" style={{ height: height * (frozen + 1) }}>
            {numbersOf(Array.from({ length: frozen + 1 }, (_, at) => at - 1))}
            <div role="row" data-slot="sheet-row">
              {seen.map((column) => (
                <div
                  key={column}
                  role="columnheader"
                  data-slot="sheet-letter"
                  style={{ left: numbers + starts[column]!, width: starts[column + 1]! - starts[column]!, height }}
                >
                  {columnName(column)}
                </div>
              ))}
            </div>
            {Array.from({ length: frozen }, (_, row) => drawRow(row, height * (row + 1)))}
            {mergesIn(0, frozen, true)}
          </div>
          <div data-slot="sheet-body">
            {numbersOf(drawn)}
            {drawn.map((row) => drawRow(row, height * (row + 1)))}
            {mergesIn(first, last, false)}
          </div>
        </div>
      </div>
    </div>
  )
}
