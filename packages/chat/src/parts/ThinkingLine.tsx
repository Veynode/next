import { TraceSpark } from "@veynode/ui"
import { Reasoning, ReasoningContent, ReasoningTrigger } from "@veynode/ui/markdown"

import type { ReactNode } from "react"

import type { ChatThought } from "../model"
import { Elapsed, spent } from "./Elapsed"
import { useLineTab } from "./in-dialog"
import { isAgent, SpeakerMark, type ChatSpeaker } from "./SpeakerMark"

export const thoughtFor = (seconds: number) => `Thought for ${spent(seconds)}`

/**
 * "Thought for 4s", opens to what it thought. A Bot has its thinking face before it. An agent has a star there and the
 * word of its turn while it still thinks, and then nothing: a tool's sticker would say that it ran one.
 */
export function ThinkingLine({
  thought,
  bot,
  still,
  beside,
  open,
  onOpenChange,
  dialog,
}: {
  thought: ChatThought
  bot: ChatSpeaker
  /** It still thinks: what is said of that, and since when. */
  still?: { word: string; since: number } | undefined
  /** After it, in the same line. */
  beside?: ReactNode
  open: boolean
  onOpenChange: (open: boolean) => void
  /** What it thought comes in a dialog, and not under the line. */
  dialog?: boolean | undefined
}) {
  const tabIndex = useLineTab()
  return (
    <Reasoning
      open={open}
      onOpenChange={onOpenChange}
      // Under a Bot's bubble, in line with its words.
      className={isAgent(bot) ? undefined : "px-3"}
    >
      <div data-fold-row="" className="flex min-w-0 items-center gap-1.5">
        <ReasoningTrigger
          tabIndex={tabIndex}
          dialog={dialog}
          isStreaming={still !== undefined}
          words={still?.word ?? thoughtFor(thought.seconds)}
          className={beside ? "whitespace-nowrap" : "w-full whitespace-nowrap"}
          icon={isAgent(bot) ? still && <TraceSpark /> : <SpeakerMark speaker={bot} mood="thinking" size={18} />}
        >
          {still && <Elapsed since={still.since} />}
        </ReasoningTrigger>
        {beside}
      </div>
      <ReasoningContent>{thought.text}</ReasoningContent>
    </Reasoning>
  )
}
