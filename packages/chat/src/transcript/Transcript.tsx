import { useMemo, useState } from "react"

import type { ChatMessage } from "../model"
import { isAgent, type ChatSpeaker } from "../parts/SpeakerMark"
import type { TakeoverAction } from "../parts/TakeoverCard"
import { type Arrival, MessageList, type ReadingPlace } from "./MessageList"
import { MessageView, type MessageViewProps } from "./MessageView"
import { agentSamples, botSamples, messageHeight } from "./row-heights"
import { askedIn, replyTo, rowsOf } from "./rows"
import { type Said, Spoken } from "./Spoken"

type TranscriptProps = ReadingPlace & {
  messages: ChatMessage[]
  /** Who answers: a Bot's face (bubbles) or an agent's sticker (plain text). */
  bot: ChatSpeaker
  /** The person answered a message's approval. */
  onAnswer?: ((messageId: string, approved: boolean) => void) | undefined
  /** The person answered a message's request to take over. */
  onTakeover?: ((messageId: string, action: TakeoverAction) => void) | undefined
  /**
   * Draws the card of a message's MCP App from what it is given, as `AppCard` does. Without it only the message's
   * text shows, as for any host without UI. The App itself runs beside the chat: a card is also drawn out of sight,
   * to know its height, and is taken away when it is scrolled out of view. So it starts, loads and keeps nothing.
   */
  renderApp?: MessageViewProps["renderApp"]
}

/** The conversation, opened at its end, with time separators. Put it in a ChatRoom. */
export function Transcript({
  messages,
  bot,
  onAnswer,
  onTakeover,
  renderApp,
  defaultPosition,
  onPositionChange,
}: TranscriptProps) {
  const plain = isAgent(bot)
  const apps = renderApp !== undefined
  const rows = useMemo(() => rowsOf(messages, { plain, apps }), [messages, plain, apps])
  // What is there when the chat opens is history, also what arrived when it was open before.
  const [opened] = useState(
    () => new Set(messages.flatMap(({ id, approval }) => (approval?.answer === undefined ? [id] : [id, replyOf(id)]))),
  )
  const arrivals = useMemo(
    () => messages.flatMap(({ id, arrival }): Arrival[] => (arrival && !opened.has(id) ? [{ id, how: arrival }] : [])),
    [messages, opened],
  )
  const asked = askedIn(messages)
  const news = messages
    .flatMap(({ id, arrival, approval, ...said }): Said[] => [
      { id, text: arrival === "received" ? inWords(said) : "" },
      { id: replyOf(id), text: (approval && replyTo(approval)) ?? "" },
    ])
    .filter(({ id, text }) => text && !opened.has(id))

  return (
    <>
      <MessageList
        // Their heights are read from other samples.
        key={plain ? "plain" : "bubbles"}
        rows={rows}
        samples={plain ? agentSamples : botSamples}
        height={messageHeight}
        arrivals={arrivals}
        // A history that comes after the chat has opened is just there.
        still={arrivals.length === 0}
        after={<div className="h-1" />}
        defaultPosition={defaultPosition}
        onPositionChange={onPositionChange}
      >
        {({ message }) => (
          <MessageView
            message={message}
            bot={bot}
            renderApp={renderApp}
            onTakeover={onTakeover && ((action) => onTakeover(message.id, action))}
            onAnswer={onAnswer && ((approved) => onAnswer(message.id, approved))}
          />
        )}
      </MessageList>
      <Spoken status={asked ? `Needs your answer: ${asked}` : ""} news={news} />
    </>
  )
}

const replyOf = (id: string) => `${id} reply`

/** What a message says to somebody who does not see it. What it waits for is said by itself. */
const inWords = ({ text, steps, work, edits }: Pick<ChatMessage, "text" | "steps" | "work" | "edits">) =>
  text ||
  work?.title ||
  steps?.map((step) => step.text).join(". ") ||
  (edits ? `${edits.length} ${edits.length === 1 ? "file" : "files"} changed` : "")
