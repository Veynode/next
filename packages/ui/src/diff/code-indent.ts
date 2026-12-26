import { type Change, startOf } from "./list-keys"

/** By a colon, a block begins there. */
const BY_COLON = /\.(py|ya?ml)$/i
/** So many lines tell how a file is indented. */
const LOOKED_AT = 2000

/** What one step of indentation is in this file: a tab, or so many spaces. */
export function stepOf(text: string, path: string): string {
  let least = Number.POSITIVE_INFINITY
  for (const line of text.split("\n", LOOKED_AT)) {
    if (line.startsWith("\t")) return "\t"
    const { length } = /^ */.exec(line)![0]
    // One space is the inside of a comment, as `/**` has it.
    if (length > 1 && line[length] !== "*" && length < line.length) least = Math.min(least, length)
  }
  if (least <= 8) return " ".repeat(least)
  return /\.py$/i.test(path) ? "    " : "  "
}

/** Return goes on as far in as its line began, and a step further after what opens a block. Undefined: as everywhere. */
export function onReturnInCode(text: string, from: number, to: number, path: string, step: string): Change | undefined {
  const before = text.slice(startOf(text, from), from)
  const indent = /^[ \t]*/.exec(before)![0]
  const last = before.trimEnd().at(-1) ?? ""
  const opens = "{[(".includes(last) && last !== "" ? last : undefined
  const isFurther = opens !== undefined || (last === ":" && BY_COLON.test(path))
  if (indent === "" && !isFurther) return undefined
  const insert = `\n${indent}${isFurther ? step : ""}`
  const at = from + insert.length
  const closes = opens && text[to] === "}])"["{[(".indexOf(opens)]
  return { from, to, insert: closes ? `${insert}\n${indent}` : insert, caret: [at, at] }
}
