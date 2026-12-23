import Anser from "anser"
import { type CSSProperties, useMemo } from "react"

import { Stretch, stretchesOf } from "../lib/stretch"

/** The terminal's colours, in theme.css. Black and white are the text's own colour there. */
const colors: Record<string, string> = {
  red: "var(--ansi-red)",
  green: "var(--ansi-green)",
  yellow: "var(--ansi-yellow)",
  blue: "var(--ansi-blue)",
  magenta: "var(--ansi-magenta)",
  cyan: "var(--ansi-cyan)",
}

/** What a line shows after a carriage return: the last thing written over it. */
const overwritten = (line: string) => line.replace(/\r+$/, "").split("\r").at(-1) ?? ""

type Piece = { content: string; style: CSSProperties | undefined }

/** Line by line, each in its coloured pieces. */
function linesOf(text: string): Piece[][] {
  const written = text.split("\n").map(overwritten).join("\n")
  const lines: Piece[][] = [[]]
  for (const part of Anser.ansiToJson(written, { use_classes: true, remove_empty: true })) {
    const style = styleOf(part)
    for (const [i, content] of part.content.split("\n").entries()) {
      if (i > 0) lines.push([])
      if (content) lines.at(-1)!.push({ content, style })
    }
  }
  return lines
}

/** What a command printed, with its colours. */
export function Ansi({ children }: { children: string }) {
  const lines = useMemo(() => linesOf(children), [children])
  const draw = (from: number, to: number) =>
    lines.slice(from, to).flatMap((line, i) => [
      ...line.map(({ content, style }, j) =>
        style ? (
          <span key={`${i} ${j}`} style={style}>
            {content}
          </span>
        ) : (
          content
        ),
      ),
      i < to - from - 1 ? "\n" : "",
    ])
  const stretches = stretchesOf(0, lines.length)
  if (stretches.length < 3) return draw(0, lines.length)
  return stretches.map(([from, to]) => (
    <Stretch
      key={from}
      first={from === 0}
      text={lines.slice(from, to).map((line) => line.map((p) => p.content).join(""))}
    >
      {() => [draw(from, to), "\n"]}
    </Stretch>
  ))
}

function styleOf({ fg, fg_truecolor, decorations }: Anser.AnserJsonEntry): CSSProperties | undefined {
  const color = fg_truecolor ? `rgb(${fg_truecolor})` : fg ? colors[fg.replace(/^ansi-(bright-)?/, "")] : undefined
  if (!color && decorations.length === 0) return undefined
  return {
    color,
    fontWeight: decorations.includes("bold") ? 600 : undefined,
    fontStyle: decorations.includes("italic") ? "italic" : undefined,
    opacity: decorations.includes("dim") ? 0.65 : undefined,
    textDecoration: decorations.includes("underline") ? "underline" : undefined,
  }
}
