/**
 * Line diffs for showing an edit: what an agent changed in a file (ACP's `diff` content: a path,
 * the text before or null for a new file, the text after). Myers' algorithm over lines, then
 * hunks with a few lines of context, the unchanged stretches between them folded, and the
 * characters that changed inside a replaced line marked.
 */

type DiffLineKind = "context" | "add" | "del"

export type DiffLine = {
  kind: DiffLineKind
  /** 1-based line numbers; a deleted line has no new number, an added one no old number. */
  oldNo?: number | undefined
  newNo?: number | undefined
  text: string
  /** The changed part of a replaced line: [start, end) in `text`. */
  mark?: readonly [number, number] | undefined
}

type DiffHunk = {
  lines: DiffLine[]
  /** Unchanged lines folded away before this hunk (shown as "Show N unchanged lines"). */
  hiddenBefore: number
  /** Where the hunk starts in `FileDiffModel.lines`, so a fold can be opened. */
  start: number
}

export type FileDiffModel = {
  /** Every line, context included: what a fold opens onto. */
  lines: DiffLine[]
  hunks: DiffHunk[]
  /** Unchanged lines folded away after the last hunk. */
  hiddenAfter: number
  additions: number
  deletions: number
  kind: "new" | "deleted" | "changed" | "unchanged"
}

/** A long diff shows so many lines at first, */
const FIRST_LINES = 12
/** and is a long one if that hides so many: a button is as high as two of them. */
const LEAST_HIDDEN = 4
/** So is one whose few lines have so many characters, such as a file that is all in one line: the styles cut that. */
const MANY_CHARACTERS = 3600

/**
 * Before which place in its lines a diff ends while only its first lines are shown. Undefined for one that is short enough
 * to be shown whole. What a fold opens onto does not count, or opening one would hide what comes after it.
 */
export function firstLines({ hunks }: Pick<FileDiffModel, "hunks">): number | undefined {
  const shown = hunks.flatMap(({ lines }) => lines)
  const characters = shown.reduce((sum, { text }) => sum + text.length, 0)
  if (shown.length < FIRST_LINES + LEAST_HIDDEN && characters < MANY_CHARACTERS) return undefined
  let left = FIRST_LINES
  const last = hunks.find(({ lines }) => {
    if (lines.length >= left) return true
    left -= lines.length
    return false
  })
  const end = hunks.at(-1)
  return last ? last.start + left : end && end.start + end.lines.length
}

type Op = { kind: DiffLineKind; a?: number; b?: number }

/** Unchanged stretches this short are shown, not folded: a fold of 2 lines saves nothing. */
const MIN_FOLD = 3

export function splitLines(text: string | null | undefined): string[] {
  if (!text) return []
  const lines = text.split(/\r?\n/)
  if (lines.at(-1) === "") lines.pop()
  return lines
}

/** The shortest edit script from `a` to `b`, as context / del / add ops. */
export function diffLines(a: readonly string[], b: readonly string[]): Op[] {
  // What both start and end with needs no search: most edits are small, and a new file is all of one kind.
  let start = 0
  while (start < a.length && start < b.length && a[start] === b[start]) start++
  let end = 0
  while (end < a.length - start && end < b.length - start && a[a.length - 1 - end] === b[b.length - 1 - end]) end++
  const same = (count: number, fromA: number, fromB: number) =>
    Array.from({ length: count }, (_, i): Op => ({ kind: "context", a: fromA + i, b: fromB + i }))
  const [old, now] = [a.slice(start, a.length - end), b.slice(start, b.length - end)]
  const middle = search(old, now, MANY_CHANGES) ?? withoutOwn(old, now)
  return [
    ...same(start, 0, 0),
    ...middle.map(({ kind, a: x, b: y }): Op => ({
      kind,
      ...(x !== undefined && { a: x + start }),
      ...(y !== undefined && { b: y + start }),
    })),
    ...same(end, a.length - end, b.length - end),
  ]
}

/** With more lines added and removed than this, only those that both sides have are searched: see `withoutOwn`. */
const MANY_CHANGES = 1000
/** With more than this of those, they all count as changed, as in what the node says of a change (`linesChanged`). */
const MOST_MOVED = 3000

/** Myers' O(ND) diff. Undefined with more than `most` changes: it keeps 2 bytes times the square of them. */
function search(a: readonly string[], b: readonly string[], most: number): Op[] | undefined {
  if (a.length === 0) return b.map((_, i) => ({ kind: "add", b: i }))
  if (b.length === 0) return a.map((_, i) => ({ kind: "del", a: i }))
  const n = a.length
  const m = b.length
  const max = n + m
  const offset = max + 1
  const v = new Int32Array(2 * max + 3)
  /** By round, how far the one before it came: on every second diagonal, from the lowest. */
  const trace: Int32Array[] = []
  let found = false
  for (let d = 0; d <= max && !found; d++) {
    if (d > most) return undefined
    const before = new Int32Array(d)
    for (let i = 0; i < d; i++) before[i] = v[offset - d + 1 + 2 * i] ?? 0
    trace.push(before)
    for (let k = -d; k <= d; k += 2) {
      let x =
        k === -d || (k !== d && (v[offset + k - 1] ?? 0) < (v[offset + k + 1] ?? 0))
          ? (v[offset + k + 1] ?? 0)
          : (v[offset + k - 1] ?? 0) + 1
      let y = x - k
      while (x < n && y < m && a[x] === b[y]) {
        x++
        y++
      }
      v[offset + k] = x
      if (x >= n && y >= m) {
        found = true
        break
      }
    }
  }
  // Walk the trace back from the end to recover the script.
  const ops: Op[] = []
  let x = n
  let y = m
  for (let d = trace.length - 1; d >= 0; d--) {
    const before = trace[d] as Int32Array
    const reached = (diagonal: number) => before[(diagonal + d - 1) / 2] ?? 0
    const k = x - y
    const down = k === -d || (k !== d && reached(k - 1) < reached(k + 1))
    const prevK = down ? k + 1 : k - 1
    const prevX = reached(prevK)
    const prevY = prevX - prevK
    while (x > prevX && y > prevY) ops.push({ kind: "context", a: --x, b: --y })
    if (d > 0) {
      if (down) ops.push({ kind: "add", b: --y })
      else ops.push({ kind: "del", a: --x })
    }
  }
  return ops.reverse()
}

/**
 * The script for too many changes to search. A line that only one side has was changed in any case, so the search is
 * for the others. When that is too much as well, everything is removed and then added.
 */
function withoutOwn(a: readonly string[], b: readonly string[]): Op[] {
  const [inA, inB] = [new Set(a), new Set(b)]
  const x = a.flatMap((line, i) => (inB.has(line) ? [i] : []))
  const y = b.flatMap((line, i) => (inA.has(line) ? [i] : []))
  const kept = search(
    x.map((i) => a[i] as string),
    y.map((i) => b[i] as string),
    MOST_MOVED,
  )?.filter((op) => op.kind === "context")
  const ops: Op[] = []
  let i = 0
  let j = 0
  const upTo = (toA: number, toB: number) => {
    while (i < toA) ops.push({ kind: "del", a: i++ })
    while (j < toB) ops.push({ kind: "add", b: j++ })
  }
  for (const op of kept ?? []) {
    upTo(x[op.a as number] as number, y[op.b as number] as number)
    ops.push({ kind: "context", a: i++, b: j++ })
  }
  upTo(a.length, b.length)
  return ops
}

/** The changed middle of a replaced line: everything between their common start and end. */
export function changedSpan(
  before: string,
  after: string,
): { before: [number, number]; after: [number, number] } | undefined {
  let start = 0
  while (start < before.length && start < after.length && before[start] === after[start]) start++
  let end = 0
  while (
    end < before.length - start &&
    end < after.length - start &&
    before[before.length - 1 - end] === after[after.length - 1 - end]
  )
    end++
  if (start === 0 && end === 0) return undefined
  return { before: [start, before.length - end], after: [start, after.length - end] }
}

/** Marks the changed characters of each deleted line paired with the added line that replaced it. */
function markReplacements(lines: DiffLine[]) {
  for (let i = 0; i < lines.length;) {
    if (lines[i]?.kind !== "del") {
      i++
      continue
    }
    let dels = i
    while (lines[dels]?.kind === "del") dels++
    let adds = dels
    while (lines[adds]?.kind === "add") adds++
    const pairs = Math.min(dels - i, adds - dels)
    for (let p = 0; p < pairs; p++) {
      const del = lines[i + p] as DiffLine
      const add = lines[dels + p] as DiffLine
      const span = changedSpan(del.text, add.text)
      if (span) {
        del.mark = span.before
        add.mark = span.after
      }
    }
    i = adds
  }
}

/**
 * A file's diff, ready to draw: hunks with `context` unchanged lines around each change, the
 * stretches between them folded.
 */
export function fileDiff(
  oldText: string | null | undefined,
  newText: string | null | undefined,
  context = 3,
): FileDiffModel {
  const a = splitLines(oldText)
  const b = splitLines(newText)
  const kind =
    oldText == null || oldText === "" ? (newText ? "new" : "unchanged") : newText == null ? "deleted" : "changed"
  const lines: DiffLine[] = diffLines(a, b).map((op) =>
    op.kind === "context"
      ? { kind: "context", oldNo: (op.a ?? 0) + 1, newNo: (op.b ?? 0) + 1, text: a[op.a ?? 0] ?? "" }
      : op.kind === "del"
        ? { kind: "del", oldNo: (op.a ?? 0) + 1, text: a[op.a ?? 0] ?? "" }
        : { kind: "add", newNo: (op.b ?? 0) + 1, text: b[op.b ?? 0] ?? "" },
  )
  markReplacements(lines)
  const additions = lines.filter((l) => l.kind === "add").length
  const deletions = lines.filter((l) => l.kind === "del").length
  if (!additions && !deletions)
    return { lines, hunks: [], hiddenAfter: lines.length, additions, deletions, kind: "unchanged" }

  // Keep the lines within `context` of a change; fold the rest.
  const keep = lines.map(() => false)
  lines.forEach((line, i) => {
    if (line.kind === "context") return
    for (let j = Math.max(0, i - context); j <= Math.min(lines.length - 1, i + context); j++) keep[j] = true
  })
  // A fold of only a few lines saves nothing: show them instead.
  for (let i = 0; i < keep.length;) {
    if (keep[i]) {
      i++
      continue
    }
    let j = i
    while (j < keep.length && !keep[j]) j++
    if (j - i <= MIN_FOLD) keep.fill(true, i, j)
    i = j
  }
  const hunks: DiffHunk[] = []
  let hidden = 0
  let current: DiffHunk | undefined
  lines.forEach((line, i) => {
    if (!keep[i]) {
      hidden++
      current = undefined
      return
    }
    if (!current) {
      current = { lines: [], hiddenBefore: hidden, start: i }
      hunks.push(current)
      hidden = 0
    }
    current.lines.push(line)
  })
  return { lines, hunks, hiddenAfter: hidden, additions, deletions, kind }
}
