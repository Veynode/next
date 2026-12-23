import type { ChatApproval, ChatMessage } from "../model"
import type { ListRow } from "./MessageList"

/** The air above a message. A Bot's or a person's bubbles in a row have less, paragraphs without bubbles more. */
const GAP = 12
const RUN = 4
const PARAGRAPH = 20

export type MessageRow = ListRow & { message: ChatMessage }

const beginsWithWords = ({ text, thought }: ChatMessage) => text !== "" && !thought
const endsWithWords = ({ text, steps, work, edits, approval, takeover }: ChatMessage) =>
  text !== "" && !steps && !work && !edits && !approval && !takeover

/**
 * The messages, each with how it stands to the one before. `plain`: the other side speaks without bubbles. `apps`:
 * a message's App is drawn under its words.
 */
export function rowsOf(messages: ChatMessage[], { plain, apps }: { plain: boolean; apps: boolean }): MessageRow[] {
  const rows: MessageRow[] = []
  for (const message of messages) {
    const row: MessageRow = {
      id: message.id,
      message,
      above: GAP,
      joins: undefined,
      news: message.from === "bot",
    }
    const last = rows.at(-1)
    if (!last) row.above = 0
    else if (last.message.from === message.from && !message.time && beginsWithWords(message)) {
      if (plain && message.from === "bot") row.above = PARAGRAPH
      else {
        row.above = RUN
        row.joins = "above"
        if (endsWithWords(last.message) && !(apps && last.message.app))
          last.joins = last.joins ? "above below" : "below"
      }
    }
    rows.push(row)
  }
  return rows
}

/** What the Bot said to the person's answer, once there is one. */
export const replyTo = ({ answer, onYes, onNo }: ChatApproval) =>
  answer === undefined ? undefined : answer ? onYes : onNo

/** What the Bot waits for, if it does. */
export function askedIn(messages: ChatMessage[]): string | undefined {
  const waits = ({ approval, takeover }: ChatMessage) =>
    (approval && approval.answer === undefined) || takeover?.state === "waiting"
  const last = messages.findLast(waits)
  return last?.approval?.question ?? last?.takeover?.task
}
