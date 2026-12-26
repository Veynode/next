import { type Coloured, type Token, tokensOf } from "./coloured"

/** Only the colours: a bold letter could be wider than the one that is typed over it. */
const plain = ({ content, color }: Token): Token => ({ content, color })

/** Of a line in its pieces the part from there to there. */
function cut(tokens: readonly Token[], from: number, to: number): Token[] {
  const part: Token[] = []
  let at = 0
  for (const token of tokens) {
    const content = token.content.slice(Math.max(0, from - at), Math.max(0, to - at))
    if (content) part.push({ ...token, content })
    at += token.content.length
  }
  return part
}

const alike = (one: string, other: string, most: number, fromEnd: boolean) => {
  let count = 0
  while (
    count < most &&
    (fromEnd ? one[one.length - 1 - count] === other[other.length - 1 - count] : one[count] === other[count])
  )
    count++
  return count
}

/** The colours of a line for what it says now: what was typed looks as the letter before it. */
export function carried(tokens: readonly Token[], line: string): Token[] | undefined {
  const was = tokens.map(({ content }) => content).join("")
  if (was === line) return tokens.map(plain)
  const least = Math.min(was.length, line.length)
  const start = alike(was, line, least, false)
  const end = alike(was, line, least - start, true)
  if (start + end === 0) return undefined
  const typed = line.slice(start, line.length - end)
  const beside = cut(tokens, Math.max(0, start - 1), Math.max(1, start))[0]
  return [
    ...cut(tokens, 0, start),
    ...(typed ? [{ ...beside, content: typed }] : []),
    ...cut(tokens, was.length - end, was.length),
  ].map(plain)
}

/**
 * The colours of a text while it is written in, from when it was coloured last: the lines before and after what has
 * changed since have the same ones, wherever they are now, and those between them as far as they fit.
 */
export function colourer(
  coloured: Coloured,
  before: readonly string[],
  now: readonly string[],
): (line: number) => readonly Token[] | undefined {
  const least = Math.min(before.length, now.length)
  let start = 0
  while (start < least && before[start] === now[start]) start++
  let end = 0
  while (end < least - start && before[before.length - 1 - end] === now[now.length - 1 - end]) end++
  return (line) => {
    const isAfter = line >= now.length - end
    const from = isAfter ? line - now.length + before.length : line
    if (!isAfter && from >= before.length - end) return undefined
    const tokens = tokensOf(coloured, from)
    return tokens && carried(tokens, now[line] ?? "")
  }
}
