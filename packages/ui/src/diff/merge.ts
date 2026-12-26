import { diffLines } from "./line-diff"

/** The lines `from` to before `to` are others now. */
type Edit = { from: number; to: number; lines: string[] }

function editsOf(was: string[], now: string[]): Edit[] {
  const edits: Edit[] = []
  let at = 0
  let edit: Edit | undefined
  for (const { kind, b } of diffLines(was, now)) {
    if (kind === "context") {
      edit = undefined
      at++
      continue
    }
    if (!edit) edits.push((edit = { from: at, to: at, lines: [] }))
    if (kind === "add") edit.lines.push(now[b!]!)
    else edit.to = ++at
  }
  return edits
}

/** A text with what two have changed in it, or undefined where both did in the same place, or right beside each other. */
export function merged(was: string, mine: string, theirs: string): string | undefined {
  const lines = was.split("\n")
  const own = editsOf(lines, mine.split("\n"))
  const others = editsOf(lines, theirs.split("\n"))
  if (own.some((one) => others.some((other) => one.from <= other.to && other.from <= one.to))) return undefined
  // From the end, so the places before it stay as they are.
  for (const { from, to, lines: now } of [...own, ...others].toSorted((one, other) => other.from - one.from))
    lines.splice(from, to - from, ...now)
  return lines.join("\n")
}
