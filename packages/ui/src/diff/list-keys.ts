/** A stretch of a text and what takes its place. `caret`: from where to where is selected then. */
export type Change = { from: number; to: number; insert: string; caret: [number, number] }

const POINT = /^([ \t]*)(?:([-*+])|(\d+)([.)]))([ \t]+)(\[[ xX]\][ \t]+)?/
const STEP = "  "

export const startOf = (text: string, at: number) => text.lastIndexOf("\n", at - 1) + 1

/** Return in a Markdown list begins its next point, and in an empty point ends the list. Undefined: as everywhere. */
export function onReturn(text: string, from: number, to: number): Change | undefined {
  const start = startOf(text, from)
  const [mark, indent = "", sign, no, dot, gap = "", box] = POINT.exec(text.slice(start, from)) ?? []
  if (mark === undefined) return undefined
  const end = text.indexOf("\n", to)
  if (!text.slice(start + mark.length, end < 0 ? undefined : end).trim())
    return { from: start, to: Math.max(to, start + mark.length), insert: "", caret: [start, start] }
  const insert = `\n${indent}${sign ?? `${Number(no) + 1}${dot}`}${gap}${box ? "[ ] " : ""}`
  const at = from + insert.length
  return { from, to, insert, caret: [at, at] }
}

/** Each line that is selected in, if only by the caret, made anew. Undefined: they stay as they are. */
function onLines(text: string, from: number, to: number, anew: (line: string) => string): Change | undefined {
  const start = startOf(text, from)
  // The line that a selection only touches is not in it.
  const last = to > from && text[to - 1] === "\n" ? to - 1 : to
  const next = text.indexOf("\n", last)
  const end = next < 0 ? text.length : next
  const lines = text.slice(start, end).split("\n")
  const made = lines.map(anew)
  const insert = made.join("\n")
  if (insert === lines.join("\n")) return undefined
  const first = made[0]!.length - lines[0]!.length
  const all = insert.length - (end - start)
  return { from: start, to: end, insert, caret: [Math.max(start, from + first), Math.max(start, to + all)] }
}

/** Tab moves the lines that are selected in, or `back` out again. In the middle of other text it is a space. */
export function onTab(text: string, from: number, to: number, back: boolean, step = STEP): Change | undefined {
  if (from === to && !back && !POINT.test(text.slice(startOf(text, from))))
    return { from, to, insert: step, caret: [from + step.length, from + step.length] }
  const further = new RegExp(`^(?: {1,${step === "\t" ? STEP.length : step.length}}|\t)`)
  return onLines(text, from, to, (line) => (back ? line.replace(further, "") : line && step + line))
}
