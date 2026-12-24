import Anser from "anser"
import { type CSSProperties, memo, useMemo, useState } from "react"

import { LINES, Stretch, stretchesOf } from "../lib/stretch"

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

type Line = Piece[]

/**
 * Reads what a command printed line by line, in the stretches it is drawn in, and goes on from there when it has printed
 * more: a running one says something many times a second, and may have printed thousands of lines before. A stretch that
 * is full stays the same array.
 */
export function ansiReader(): (text: string) => Line[][] {
  /** What was read, up to the end of a line. */
  let read = ""
  let full: Line[][] = []
  /** Those after the full stretches. */
  let last: Line[] = []
  let anser = new Anser()
  /** Of what comes next, if no escape does. */
  let style: CSSProperties | undefined

  const linesOf = (by: Anser, text: string) => {
    const written = text.split("\n").map(overwritten).join("\n")
    const lines: Line[] = [[]]
    let now = style
    // The first part comes before any escape.
    for (const [n, part] of by.ansiToJson(written, { use_classes: true }).entries()) {
      if (n > 0) now = styleOf(part)
      for (const [i, content] of part.content.split("\n").entries()) {
        if (i > 0) lines.push([])
        if (content) lines.at(-1)!.push({ content, style: now })
      }
    }
    return { lines, now }
  }

  return (text) => {
    if (!text.startsWith(read)) {
      read = ""
      full = []
      last = []
      anser = new Anser()
      style = undefined
    }
    const end = text.lastIndexOf("\n") + 1
    if (end > read.length) {
      const more = linesOf(anser, text.slice(read.length, end))
      style = more.now
      // After the last break is nothing.
      const lines = [...last, ...more.lines.slice(0, -1)]
      const stretches = stretchesOf(0, lines.length).map(([from, to]) => lines.slice(from, to))
      last = lines.length % LINES === 0 ? [] : stretches.pop()!
      full = [...full, ...stretches]
      read = text.slice(0, end)
    }
    // The line it still writes is read each time, by one that is thrown away.
    const rest = linesOf(Object.assign(new Anser(), structuredClone(anser)), text.slice(end))
    return [...full, [...last, ...rest.lines]]
  }
}

const drawn = (lines: Line[]) =>
  lines.flatMap((line, i) => [
    ...line.map(({ content, style }, j) =>
      style ? (
        <span key={`${i} ${j}`} style={style}>
          {content}
        </span>
      ) : (
        content
      ),
    ),
    i < lines.length - 1 ? "\n" : "",
  ])

/** Drawn again only with other lines: the rest of a long output stays as it is. */
const Part = memo(({ lines, first }: { lines: Line[]; first: boolean }) => (
  <Stretch first={first} text={lines.map((line) => line.map((p) => p.content).join(""))}>
    {() => [drawn(lines), "\n"]}
  </Stretch>
))
Part.displayName = "Part"

/** What a command printed, with its colours. */
export function Ansi({ children }: { children: string }) {
  const [read] = useState(ansiReader)
  const stretches = useMemo(() => read(children), [read, children])
  if (stretches.length < 3) return drawn(stretches.flat())
  return stretches.map((lines, i) => <Part key={i} first={i === 0} lines={lines} />)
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
