import type { ReactNode } from "react"
import { Bubble, BubbleContent, Message, MessageContent } from "@veynode/ui"

import type { ChatMessage } from "../model"
import { ApprovalCard } from "../parts/ApprovalCard"
import { EditSteps } from "../parts/EditSteps"
import { useKept } from "../parts/kept"
import { isAgent, type ChatSpeaker } from "../parts/SpeakerMark"
import { StepTrace } from "../parts/StepTrace"
import { TakeoverCard, type TakeoverAction } from "../parts/TakeoverCard"
import { ThinkingLine } from "../parts/ThinkingLine"
import { TimeMark } from "../parts/TimeMark"
import { WorkStep } from "../parts/WorkStep"

export type MessageViewProps = {
  message: ChatMessage
  /** Whose faces the Bot's parts wear (thinking, approval). */
  bot: ChatSpeaker
  onAnswer?: ((approved: boolean) => void) | undefined
  onTakeover?: ((action: TakeoverAction) => void) | undefined
  renderApp?: ((appId: string) => ReactNode) | undefined
}

/**
 * One message: its time, what the Bot thought, the bubble, what it did, its work, the files it changed, its question.
 * How high it is, is worked out in row-heights.tsx: what changes here may change there.
 */
export function MessageView({ message, bot, onAnswer, onTakeover, renderApp }: MessageViewProps) {
  const mine = message.from === "me"
  const [thinking, setThinking] = useKept("thought", false)
  return (
    <div>
      {message.time && <TimeMark>{message.time}</TimeMark>}
      <Message align={mine ? "end" : "start"}>
        <MessageContent className="gap-2">
          {message.thought && (
            <ThinkingLine thought={message.thought} bot={bot} open={thinking} onOpenChange={setThinking} />
          )}
          {message.text && (
            // An agent's words are the page's text, not something said: no bubble.
            <Bubble align={mine ? "end" : "start"} variant={mine ? "default" : isAgent(bot) ? "ghost" : "secondary"}>
              <BubbleContent>{message.text}</BubbleContent>
            </Bubble>
          )}
          {message.steps && <StepTrace steps={message.steps} className={isAgent(bot) ? "px-0" : undefined} />}
          {message.work && <WorkStep work={message.work} />}
          {message.app && renderApp?.(message.app)}
          {message.edits && <EditSteps edits={message.edits} />}
          {message.approval && (
            <ApprovalCard id={message.id} approval={message.approval} bot={bot} onAnswer={onAnswer} />
          )}
          {message.takeover && <TakeoverCard takeover={message.takeover} onAction={onTakeover} />}
        </MessageContent>
      </Message>
    </div>
  )
}
