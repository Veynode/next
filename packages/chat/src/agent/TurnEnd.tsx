import { useCopy } from "@veynode/ui"
import { CheckIcon, CopyIcon } from "lucide-react"

import { timeOf } from "./rows"
import type { TextItem } from "./timeline"
import { useBeside } from "./use-background"

type TurnEndProps = {
  /** The row it is in. */
  row: string
  /** What the agent said last in the turn. */
  words: TextItem[]
  /** When it ended, if anybody knows. */
  at?: number | undefined
  /** It is seen without a pointer over it. */
  latest?: boolean | undefined
}

/**
 * Under the last words of a turn that is over: a button that copies them as they were written, in Markdown, and when
 * that was. Its room is there also while it is not seen. What goes on in the background all the same is said behind it, and
 * then all of it is seen.
 */
export function TurnEnd({ row, words, at, latest }: TurnEndProps) {
  const beside = useBeside(row, false)
  const [copied, copy] = useCopy()
  return (
    <div data-slot="turn-end" data-latest={latest || beside ? "" : undefined}>
      <button
        type="button"
        aria-label={copied ? "Copied" : "Copy the answer"}
        onClick={() => void copy(words.map(({ text }) => text.trim()).join("\n\n"))}
      >
        {copied ? <CheckIcon aria-hidden /> : <CopyIcon aria-hidden />}
      </button>
      {at !== undefined && <time dateTime={new Date(at).toISOString()}>{timeOf(at)}</time>}
      {beside && <div className="ml-3.5">{beside}</div>}
    </div>
  )
}
