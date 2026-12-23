/** A coloured token of a line, and the part of the line marked as changed. */
export type Piece = { text: string; color?: string | undefined; fontStyle?: number | undefined; marked: boolean }

type Tok = { content: string; color?: string | undefined; fontStyle?: number | undefined }

/**
 * A line's pieces to draw: its syntax tokens (or the whole line as one), cut where the changed
 * span starts and ends, so colour and the change mark show together. Returns undefined when the
 * tokens do not spell the line (a mismatch means plain text is safer).
 */
export function linePieces(
  text: string,
  tokens: readonly Tok[] | undefined,
  mark: readonly [number, number] | undefined,
): Piece[] | undefined {
  const toks = tokens ?? [{ content: text }]
  if (toks.map((t) => t.content).join("") !== text) return undefined
  const [a, b] = mark ?? [-1, -1]
  const out: Piece[] = []
  let at = 0
  for (const t of toks) {
    const end = at + t.content.length
    const cuts = [at, ...[a, b].filter((c) => c > at && c < end), end]
    for (let i = 0; i < cuts.length - 1; i++) {
      const from = cuts[i] as number
      const to = cuts[i + 1] as number
      if (to > from)
        out.push({ text: text.slice(from, to), color: t.color, fontStyle: t.fontStyle, marked: from >= a && to <= b })
    }
    at = end
  }
  return out
}
