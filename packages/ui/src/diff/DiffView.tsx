import { type CSSProperties, memo, type Ref, useMemo, useState, type ReactNode } from "react"
import { ChevronsUpDownIcon } from "lucide-react"

import { Stretch, stretchesOf } from "../lib/stretch"
import { Checkbox } from "../primitives/checkbox"
import { type HighlightedSides, tokensOf } from "./highlight"
import { fileDiff, type DiffLine, type FileDiffModel, firstLines } from "./line-diff"
import { LineText } from "./LineText"

/**
 * Changed lines that are chosen together, from one place in the model's lines to before another. `off`: the places of
 * those that are not, while the others are.
 */
export type DiffPick = { from: number; to: number; on: boolean; off: readonly number[] }

/** Two versions of a text of which neither is the newer one: what the old and the new one are called. */
type Versus = readonly [string, string]

type Picks = {
  /** Has a box beside the first line of each, or what stands `over` it. In their order. */
  picks?: readonly DiffPick[] | undefined
  /** `at`: which of the picks. `line`: the place of the one line it is about. */
  onPick?: ((at: number, on: boolean, line?: number) => void) | undefined
}

/** What is to be said of a line, by its place in the model's lines. It stands before the line, in place of the old number. */
type Note = ((place: number) => ReactNode) | undefined

export type DiffViewProps = Picks & {
  /** What stands over each of the picks instead of a box, to choose with. */
  over?: ((at: number) => ReactNode) | undefined
  versus?: Versus | undefined
  /** The same function for the same text. */
  note?: Note
  /** The text before; null or empty for a new file. */
  oldText?: string | null | undefined
  /** The text after; null for a deleted file. */
  newText?: string | null | undefined
  /** A model already computed (by FileDiff, which also shows its counts). */
  model?: FileDiffModel | undefined
  /** Both sides coloured (useHighlightedSides); plain until they arrive. */
  sides?: HighlightedSides | undefined
  /** The unchanged stretches that are shown, by their place. Without it, it keeps them by itself. */
  unfolded?: ReadonlySet<number> | undefined
  onUnfoldedChange?: ((unfolded: ReadonlySet<number>) => void) | undefined
  /** Long lines wrap. Without it they scroll sideways, all together. */
  wraps?: boolean | undefined
  /** Whether a long one shows all of its lines, or the first ones over a button. Without it, it has no button. */
  whole?: boolean | undefined
  onWholeChange?: ((whole: boolean) => void) | undefined
  /** What it is drawn in, to look for its selected lines (`selectedLines`). */
  ref?: Ref<HTMLDivElement> | undefined
}

function Text({ line, sides }: { line: DiffLine; sides?: HighlightedSides | undefined }): ReactNode {
  const tokens = !sides
    ? undefined
    : line.kind === "del"
      ? tokensOf(sides.old, (line.oldNo ?? 0) - 1)
      : tokensOf(sides.new, (line.newNo ?? 0) - 1)
  return line.text ? <LineText text={line.text} tokens={tokens} mark={line.mark} /> : " "
}

type RowProps = {
  line: DiffLine
  sides?: HighlightedSides | undefined
  /** It is among lines that are not chosen. */
  off: boolean
  /** Others of its change are. */
  some: boolean
  /** The box that stands before it, or its room. Undefined where nothing is chosen. */
  box?: ReactNode
  /** Chooses it by itself, or leaves it. */
  onPick?: ((on: boolean) => void) | undefined
  note: ReactNode
  versus: Versus | undefined
}

function Row({ line, sides, off, some, box, onPick, note, versus: [old, now] = ["Removed", "Added"] }: RowProps) {
  return (
    <div data-slot="diff-line" data-kind={line.kind} data-off={off || undefined} data-some={some || undefined}>
      {box !== undefined && <span data-slot="diff-pick">{box}</span>}
      {onPick && (
        <button
          type="button"
          data-slot="diff-pick-line"
          // The box before the change is there for the keyboard: one stop for each line would be too many.
          tabIndex={-1}
          aria-pressed={!off}
          aria-label={`${line.kind === "add" ? now : old} line ${line.newNo ?? line.oldNo}`}
          title={off ? "Take this line too" : "Leave this line out"}
          onClick={() => onPick(off)}
        />
      )}
      {note === undefined ? (
        <span data-slot="diff-no">{line.oldNo ?? ""}</span>
      ) : (
        <span data-slot="diff-note">{note}</span>
      )}
      <span data-slot="diff-no">{line.newNo ?? ""}</span>
      <span data-slot="diff-sign" aria-hidden>
        {line.kind === "add" ? "+" : line.kind === "del" ? "−" : ""}
      </span>
      <span data-slot="diff-text">
        <span className="sr-only">{line.kind === "context" ? "" : `${line.kind === "add" ? now : old}: `}</span>
        <Text line={line} sides={sides} />
      </span>
    </div>
  )
}

type LinesProps = Picks & {
  lines: DiffLine[]
  from: number
  to: number
  sides?: HighlightedSides | undefined
  note: Note
  versus: Versus | undefined
}

const Lines = memo(function Lines({ lines, from, to, sides, picks, onPick, note, versus }: LinesProps) {
  const own = lines.slice(from, to)
  const kind = own[0]?.kind
  const row = (line: DiffLine, i: number) => {
    const place = from + i
    const at = line.kind === "context" || !picks ? -1 : picks.findIndex((pick) => place < pick.to)
    const pick = picks?.[at]
    const box = onPick && pick && pick.from === place && (
      <Checkbox
        checked={pick.on && pick.off.length === 0}
        indeterminate={pick.off.length > 0}
        onCheckedChange={(on) => onPick(at, on)}
        aria-label={`Change ${at + 1}`}
      />
    )
    return (
      <Row
        key={i}
        line={line}
        sides={sides}
        off={pick !== undefined && (!pick.on || pick.off.includes(place))}
        some={pick !== undefined && pick.off.length > 0}
        box={onPick && picks && (box || null)}
        onPick={onPick && pick && pick.to - pick.from > 1 ? (on) => onPick(at, on, place) : undefined}
        note={note?.(place)}
        versus={versus}
      />
    )
  }
  return (
    <Stretch
      text={own.map(({ text }) => text)}
      first={from === 0}
      from={from}
      far={own.every((line) => line.kind === kind) ? kind : undefined}
    >
      {() => own.map(row)}
    </Stretch>
  )
})

function Fold({ count, onOpen }: { count: number; onOpen: () => void }) {
  return (
    <button type="button" data-slot="diff-fold" onClick={onOpen}>
      <ChevronsUpDownIcon className="size-3.5" />
      Show {count} unchanged {count === 1 ? "line" : "lines"}
    </button>
  )
}

/**
 * A file's changes, line by line: two columns of line numbers, a sign, the line; the characters
 * that changed inside a replaced line marked, in the file's syntax colours when they have loaded. Unchanged stretches are folded; each fold opens on
 * its own. Long lines scroll sideways, so the columns stay in line, unless it `wraps`. With `picks` each change can be
 * chosen or left, by its box or line by line at its numbers, or with what is `over` it, and what is left is pale.
 */
export function DiffView(props: DiffViewProps) {
  const { oldText, newText, model, sides, unfolded, onUnfoldedChange, picks, onPick, over, versus, note, ref } = props
  const { wraps, whole, onWholeChange } = props
  const diff = useMemo(() => model ?? fileDiff(oldText, newText), [model, oldText, newText])
  const [own, setOwn] = useState<ReadonlySet<number>>(() => new Set())
  const open = unfolded ?? own
  const openFold = (i: number) => {
    const next = new Set(open).add(i)
    setOwn(next)
    onUnfoldedChange?.(next)
  }

  const parts: ReactNode[] = []
  const show = (from: number, to: number) => {
    const at = over ? (picks ?? []).findIndex((pick) => pick.from >= from && pick.from < to) : -1
    if (at !== -1) {
      const { from: place, to: next } = picks![at]!
      showLines(from, place)
      parts.push(
        <div key={`over${at}`} data-slot="diff-over">
          {over!(at)}
        </div>,
      )
      showLines(place, next)
      show(next, to)
    } else showLines(from, to)
  }
  const showLines = (from: number, to: number) => {
    for (const [start, end] of stretchesOf(from, to))
      parts.push(
        <Lines
          key={start}
          lines={diff.lines}
          from={start}
          to={end}
          sides={sides}
          picks={picks}
          onPick={onPick}
          note={note}
          versus={versus}
        />,
      )
  }
  const last = diff.hunks.length
  const first = whole === undefined ? undefined : firstLines(diff)
  const until = whole || first === undefined ? diff.lines.length : first
  let end = 0
  diff.hunks.forEach((hunk, i) => {
    if (hunk.start >= until) return
    if (hunk.hiddenBefore) {
      if (open.has(i)) show(end, hunk.start)
      else parts.push(<Fold key={`fold${i}`} count={hunk.hiddenBefore} onOpen={() => openFold(i)} />)
    }
    end = Math.min(hunk.start + hunk.lines.length, until)
    show(hunk.start, end)
  })
  if (diff.hiddenAfter && until === diff.lines.length) {
    if (open.has(last)) show(end, diff.lines.length)
    else parts.push(<Fold key="fold-end" count={diff.hiddenAfter} onOpen={() => openFold(last)} />)
  }

  /** All that are there once it is whole: without those in a fold that is closed. */
  const count = diff.hunks.reduce(
    (sum, { lines, hiddenBefore }, i) => sum + lines.length + (open.has(i) ? hiddenBefore : 0),
    open.has(last) ? diff.hiddenAfter : 0,
  )
  const final = diff.lines.at(-1)
  const digits = String(Math.max(final?.oldNo ?? 0, final?.newNo ?? 0)).length
  return (
    <div ref={ref} data-slot="diff" role="table" aria-label="Changes">
      <div
        data-slot="diff-scroll"
        data-picks={picks && onPick && ""}
        data-versus={versus && ""}
        data-notes={note && ""}
        data-wraps={wraps && ""}
        data-first={first !== undefined && !whole ? "" : undefined}
        style={{ "--digits": digits } as CSSProperties}
      >
        {parts}
      </div>
      {first !== undefined && (
        <button type="button" data-slot="diff-more" aria-expanded={whole} onClick={() => onWholeChange?.(!whole)}>
          {whole ? "Show less" : count === 1 ? "Show the whole line" : `Show all ${count} lines`}
        </button>
      )}
    </div>
  )
}
