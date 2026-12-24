import { TraceLine, TraceSpark, TraceTitle } from "@veynode/ui"
import { use } from "react"

import { Elapsed } from "../parts/Elapsed"
import { airUnder, type Row } from "./rows"
import { ThinkingContext } from "./thinking"
import type { DrawWords } from "./use-background"
import { useQuiet } from "./use-quiet"

type LastLineProps = {
  /** The last row. */
  end: Row
  /** When the last thing came, while the agent works and no row says so. */
  at: number | undefined
  /** It was asked to go on, and nothing came of that yet. */
  again: boolean
  /** The last row is a prompt that is still on its way to its place: that comes to rest first. */
  arrives: boolean
  /** What goes on in the background, also when the turn is over. */
  beside: DrawWords
}

/**
 * The line under the last row: that the agent thinks, and what goes on in the background. What came last shows by itself
 * for a while that the agent works, except what the person said or did.
 *
 * It has its room also when it says nothing, just where the next row will be, so the talk stays where it is as the words
 * come and go. Two rows have that room in them, and say themselves what goes on in the background (`BesideContext`). One
 * that begins with a thought is as high, and the line comes back with the next row. The end of an answer (`TurnEnd`) is
 * lower by a little, which stays free under it: nothing moves when a turn ends.
 */
export function LastLine({ end, at, again, arrives, beside }: LastLineProps) {
  const { item } = end
  const word = use(ThinkingContext)
  const quiet = useQuiet(item, at)
  const waits = !again && (item.kind === "text" || item.kind === "tool")
  const since = waits ? quiet : at
  // `TurnEnd` is 32px high.
  if (end.ends) return <div className="text-sm" style={{ height: `calc(${airUnder(end)}px + 1lh - 32px)` }} />
  if (item.kind === "thought" && at === undefined) return null
  return (
    <div className="flex h-lh items-center gap-1.5 text-sm" style={{ marginTop: airUnder(end) }}>
      {since !== undefined && (
        <TraceLine
          // Each prompt has its own: it comes anew after the one that is sent while the agent works.
          key={item.kind === "prompt" ? end.id : undefined}
          status="running"
          data-later={arrives ? "sent" : waits || undefined}
        >
          <TraceSpark />
          <TraceTitle>{word}</TraceTitle>
          {/* With its room from the beginning, for what stands behind it. */}
          <span className="min-w-[3ch] flex-none">
            <Elapsed since={since} />
          </span>
        </TraceLine>
      )}
      {beside(since === undefined ? "line" : "thinking")}
    </div>
  )
}
