import type { Token } from "./coloured"
import { linePieces } from "./pieces"

const FONT_ITALIC = 1
const FONT_BOLD = 2

/** The text of a line in its colours, if they are those of this text, and what changed in it marked. */
export function LineText({
  text,
  tokens,
  mark,
}: {
  text: string
  tokens?: readonly Token[] | undefined
  mark?: readonly [number, number] | undefined
}) {
  const pieces = linePieces(text, tokens, mark) ?? linePieces(text, undefined, mark)
  return pieces?.map((p, i) => {
    const style =
      p.color || p.fontStyle
        ? {
            color: p.color,
            fontStyle: (p.fontStyle ?? 0) & FONT_ITALIC ? "italic" : undefined,
            fontWeight: (p.fontStyle ?? 0) & FONT_BOLD ? 600 : undefined,
          }
        : undefined
    return p.marked ? (
      <mark key={i} data-slot="diff-mark" style={style}>
        {p.text}
      </mark>
    ) : (
      <span key={i} style={style}>
        {p.text}
      </span>
    )
  })
}
