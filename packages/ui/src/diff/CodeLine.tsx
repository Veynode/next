import type { Token } from "./coloured"
import { LineText } from "./LineText"

type CodeLineProps = {
  no: number
  text: string
  tokens?: readonly Token[] | undefined
  /** The caret is in it. */
  isNow?: boolean
}

/** A line of a file with its number. A long one wraps: so all of it is there to read, also on a phone. */
export function CodeLine({ no, text, tokens, isNow }: CodeLineProps) {
  return (
    <div data-slot="code-line" data-no={no} data-now={isNow ? "" : undefined}>
      <span data-slot="code-no">{no}</span>
      <span data-slot="code-text">
        <LineText text={text} tokens={tokens} />
      </span>
    </div>
  )
}
