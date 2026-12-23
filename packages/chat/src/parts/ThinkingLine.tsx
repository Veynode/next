import { Reasoning, ReasoningContent, ReasoningTrigger } from "@veynode/ui/markdown"

import type { ChatThought } from "../model"
import { isAgent, SpeakerMark, type ChatSpeaker } from "./SpeakerMark"

/**
 * "Thought for 4 seconds", opens to what it thought. Streaming shows "Thinking…". A Bot has its thinking face
 * before it; an agent has nothing: a thought is no object, and a tool's sticker would say that it runs one.
 */
export function ThinkingLine({
  thought,
  bot,
  streaming,
  open,
  onOpenChange,
}: {
  thought: ChatThought
  bot: ChatSpeaker
  streaming?: boolean | undefined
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
      <ReasoningTrigger
        tabIndex={-1}
        isStreaming={streaming}
        duration={thought.seconds}
        className="whitespace-nowrap"
        icon={!isAgent(bot) && <SpeakerMark speaker={bot} mood="thinking" size={18} />}
      />
      <ReasoningContent>{thought.text}</ReasoningContent>
    </Reasoning>
  )
}
