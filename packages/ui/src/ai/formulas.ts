/**
 * Finds the formulas of an answer, in all the ways models write them, and writes each in the one way that nothing else in
 * Markdown looks like: `$$ … $$` on one line. Whatever cuts an answer into blocks, closes what is open in it or looks for
 * emphasis then leaves them alone.
 */

/** Before a formula that has a line of its own. In no text anybody writes. */
export const DISPLAYED = "\uE000"

/** A longer one is text that has a dollar at both ends. */
const LONGEST = 8192

export type Formulas = {
  text: string
  /** There is a formula in it, or one has begun. */
  some: boolean
}

/** `streaming`: more is coming, so what has begun to be a formula is left out until it is one. */
export function withFormulas(text: string, streaming = false): Formulas {
  if (!/\$|\\[([]/.test(text)) return { text, some: false }
  let out = ""
  let from = 0
  let some = false
  let at = 0
  while (at < text.length) {
    const code = codeAt(text, at)
    if (code !== undefined) {
      at = code
      continue
    }
    const formula = formulaAt(text, at, streaming)
    if (formula === "open") return { text: out + text.slice(from, at), some: true }
    if (formula) {
      out += text.slice(from, at)
      // Dollars that touch those of the one before would be one sign with them.
      if (out.endsWith("$")) out += "\u200B"
      out += `$$ ${formula.displayed ? DISPLAYED : ""}${formula.tex} $$`
      from = at = formula.end
      some = true
    } else if (text.startsWith("$$", at)) {
      // Not one: what draws them must not take it for the beginning of one either.
      out += `${text.slice(from, at)}\\$\\$`
      from = at += 2
    } else at += text[at] === "\\" ? 2 : 1
  }
  return some ? { text: out + text.slice(from), some } : { text, some }
}

/** What comes before a block in a quote or a list. */
const LEAD = String.raw`(?:[ \t]|>|[-*+][ \t]|\d+[.)][ \t])*`
const FENCE = new RegExp(`${LEAD}(\`{3,}(?=[^\`\n]*(?:\n|$))|~{3,})`, "y")
const TICKS = /`+/y
/** Where a link goes, and an address by itself: a dollar in there is part of it. */
const ADDRESS = /\]\([^)\s]*|https?:\/\/[^\s)]*/y

const startsLine = (text: string, at: number) => at === 0 || text[at - 1] === "\n"
const matchAt = (pattern: RegExp, text: string, at: number) => {
  pattern.lastIndex = at
  return pattern.exec(text)
}

/** Where code or an address ends that begins here. */
function codeAt(text: string, at: number): number | undefined {
  const fence = startsLine(text, at) ? matchAt(FENCE, text, at) : null
  if (fence) {
    const [open, marks] = fence as unknown as [string, string]
    const close = new RegExp(`^[ \\t>]*${marks}${marks[0]}*[ \\t]*$`, "gm")
    close.lastIndex = at + open.length
    const end = close.exec(text)
    return end ? end.index + end[0].length : text.length
  }
  if (text[at] === "`") {
    const [ticks] = matchAt(TICKS, text, at)!
    let end = at + ticks.length
    for (let next = text.indexOf("`", end); next !== -1; next = text.indexOf("`", end)) {
      const [others] = matchAt(TICKS, text, next)!
      if (/\n[ \t]*\n/.test(text.slice(end, next))) break
      end = next + others.length
      if (others === ticks) return end
    }
    return at + ticks.length
  }
  const address = text[at] === "]" || text[at] === "h" ? matchAt(ADDRESS, text, at) : null
  return address ? at + address[0].length : undefined
}

type Formula = { tex: string; displayed: boolean; end: number }

const isBlank = (char: string | undefined) => char === undefined || /\s/.test(char)

/** `$x$`, `$$x$$`, `\(x\)` or `\[x\]` from here on. "open": it has begun, and the text ends before it does. */
function formulaAt(text: string, at: number, streaming: boolean): Formula | "open" | undefined {
  const [first, second] = [text[at], text[at + 1]]
  const opens = first === "\\" ? second === "(" || second === "[" : first === "$"
  if (!opens) return undefined
  // A price or the name of a variable begins like it, so for one dollar more has to be right.
  const single = first === "$" && second !== "$"
  if (single && isBlank(second)) return undefined
  if (!single && first === "$" && text[at + 2] === "$") return undefined
  const start = at + (single ? 1 : 2)
  const close = first === "$" ? (single ? "$" : "$$") : second === "(" ? "\\)" : "\\]"
  const line = text.slice(text.lastIndexOf("\n", at - 1) + 1, at)
  // With a line of its own, there may be an empty one in it.
  const isBlock = !single && second !== "(" && /^[ \t]*(\n|$)/.test(text.slice(start)) && ONLY_LEAD.test(line)
  let depth = 0
  for (let i = start; i < text.length && i - start < LONGEST;) {
    const char = text[i]!
    if (depth <= 0 && text.startsWith(close, i)) {
      const end = i + close.length
      if (single && (isBlank(text[i - 1]) || !closes(text, start, i, streaming))) return undefined
      const tex = oneLine(text.slice(start, i), line)
      return tex && !tex.includes("$$") ? { tex, displayed: !single && second !== "(", end } : undefined
    }
    if (char === "\n" && (single || (!isBlock && /^\n[ \t>]*(\n|$)/.test(text.slice(i, i + 80))))) {
      // The empty line may be the beginning of the next one with words.
      return !single && streaming && !text.slice(i).trim() ? "open" : undefined
    }
    if (depth <= 0 && first === "\\" && /^\\[([]/.test(text.slice(i, i + 2))) return undefined
    // Code begins there, which may have the next dollar in it.
    if (first === "$" && char === "`") return undefined
    if (char === "{") depth++
    else if (char === "}") depth--
    i += char === "\\" ? 2 : 1
  }
  return streaming && text.length - start < LONGEST && (!single || TEX.test(text.slice(start))) ? "open" : undefined
}

/** In no price and no name of a variable: a formula with one dollar has begun. */
const TEX = /^\\[A-Za-z]|\^|_\{|\\[A-Za-z]+\{/
const ONLY_LEAD = new RegExp(`^${LEAD}$`)

/** What is between the name of a variable and the next one. Chinese has no blank there. */
const BETWEEN = /[-/:=.,;"'@+\p{Script_Extensions=Han}，；：]/u
const VARIABLE = /^(?:[A-Z][A-Z0-9_]+|\{\w+\})$/

/** Whether one dollar ends a formula here: not before the number of a price, or the name of a second variable. */
function closes(text: string, start: number, at: number, streaming: boolean): boolean {
  const after = text.slice(at + 1, at + 3)
  const isPrice = /\d/.test(text[start]!)
  const isPath = BETWEEN.test(text[at - 1]!) || VARIABLE.test(text.slice(start, at))
  // It is not known yet what comes.
  if (streaming && !after.trim()) return TEX.test(text.slice(start, at)) || !(isPrice || isPath)
  return !/^\d/.test(after) && !(isPrice && /^\s\d/.test(after)) && !(isPath && /^[A-Za-z_{(]/.test(after))
}

/** TeX does not mind where its lines end, but for a comment. Those of a quote have its mark in them. */
function oneLine(tex: string, line: string): string {
  const inQuote = /^[ \t]*>/.test(line)
  // In a row of a table a bar would end the cell, and is written `\|` for that.
  const inRow = /^[ \t>]*\|/.test(line)
  return (inRow ? tex.replaceAll(/\\?\|/g, "\\vert ") : tex)
    .split("\n")
    .map((one, i) => (inQuote && i > 0 ? one.replace(/^[ \t]*(?:>[ \t]?)+/, "") : one).replace(/(?<!\\)%.*/, ""))
    .join(" ")
    .trim()
}
