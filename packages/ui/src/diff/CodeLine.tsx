import type { Token } from "./coloured"
import { LineText } from "./LineText"

/** A line of a file with its number. A long one wraps: so all of it is there to read, also on a phone. */
export function CodeLine({ no, text, tokens }: { no: number; text: string; tokens?: readonly Token[] | undefined }) {
  return (
    <div data-slot="code-line" data-no={no}>
      <span data-slot="code-no">{no}</span>
      <span data-slot="code-text">
        <LineText text={text} tokens={tokens} />
      </span>
    </div>
  )
}
