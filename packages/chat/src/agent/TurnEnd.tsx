import { useCopy } from "@veynode/ui"
import { CheckIcon, CopyIcon } from "lucide-react"

import { timeOf } from "./rows"
import type { TextItem } from "./timeline"

type TurnEndProps = {
  /** What the agent said last in the turn. */
  words: TextItem[]
  /** When it ended, if anybody knows. */
  at?: number | undefined
  /** It is seen without a pointer over it. */
  latest?: boolean | undefined
}

/**
 * Under the last words of a turn that is over: a button that copies them as they were written, in Markdown, and when
 * that was. Its room is there also while it is not seen.
 */
export function TurnEnd({ words, at, latest }: TurnEndProps) {
  const [copied, copy] = useCopy()
  return (
    <div data-slot="turn-end" data-latest={latest ? "" : undefined}>
      <button
        type="button"
        aria-label={copied ? "Copied" : "Copy the answer"}
        onClick={() => void copy(words.map(({ text }) => text.trim()).join("\n\n"))}
      >
        {copied ? <CheckIcon aria-hidden /> : <CopyIcon aria-hidden />}
      </button>
      {at !== undefined && <time dateTime={new Date(at).toISOString()}>{timeOf(at)}</time>}
    </div>
  )
}
