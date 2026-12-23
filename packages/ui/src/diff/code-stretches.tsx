import { Stretch, stretchesOf } from "../lib/stretch"
import type { Token } from "./coloured"

/**
 * The lines of a block as Streamdown's tokens. It draws each in an element of its own, so a long block is given to it in
 * stretches: to Streamdown each is a line of one token, whose text is what draws them.
 */
export function inStretches(lines: string[], tokensIn: (line: string, i: number) => Token[]): Token[][] {
  const stretches = stretchesOf(0, lines.length)
  if (stretches.length < 3) return lines.map(tokensIn)
  return stretches.map(([from, to]) => {
    const own = lines.slice(from, to)
    const drawn = (
      <Stretch text={own} first={from === 0}>
        {() =>
          own.map((line, i) => (
            <span key={i} className="block">
              {line
                ? tokensIn(line, from + i).map(({ content, color }, j) => (
                    <span key={j} style={{ color }}>
                      {content}
                    </span>
                  ))
                : "\n"}
            </span>
          ))
        }
      </Stretch>
    )
    return [{ content: drawn as unknown as string }]
  })
}
