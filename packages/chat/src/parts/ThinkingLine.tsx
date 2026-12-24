import { TraceSpark } from "@veynode/ui"
import { Reasoning, ReasoningContent, ReasoningTrigger } from "@veynode/ui/markdown"

import type { ReactNode } from "react"

import type { ChatThought } from "../model"
import { Elapsed, spent } from "./Elapsed"
import { isAgent, SpeakerMark, type ChatSpeaker } from "./SpeakerMark"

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
}: {
  thought: ChatThought
  bot: ChatSpeaker
  /** It still thinks: what is said of that, and since when. */
  still?: { word: string; since: number } | undefined
  /** After it, in the same line. */
  beside?: ReactNode
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  return (
    <Reasoning
      open={open}
      onOpenChange={onOpenChange}
      // Under a Bot's bubble, in line with its words.
      className={isAgent(bot) ? undefined : "px-3"}
    >
      {/* The Tab key goes past what only folds, here and in tool steps and diffs, to what can be answered. */}
      <div className="flex items-center gap-1.5">
        <ReasoningTrigger
          tabIndex={-1}
          isStreaming={still !== undefined}
          words={still?.word ?? `Thought for ${spent(thought.seconds)}`}
          className="whitespace-nowrap"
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
