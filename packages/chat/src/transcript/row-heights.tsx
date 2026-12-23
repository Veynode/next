import { heightOf, heightSample, type Readings, type Sample } from "@veynode/virtual-list"
import { px, textIn, WORDS } from "@veynode/virtual-list/text"

import type { ChatApproval, ChatMessage, ChatTakeover } from "../model"
import type { ChatSpeaker } from "../parts/SpeakerMark"
import { readTakeover } from "../parts/takeover-height"
import { MessageView } from "./MessageView"
import { type MessageRow, replyTo } from "./rows"

/**
 * How high a message is, before it is drawn. The messages below are drawn once out of sight, and what is said here is
 * only how others differ from them. Undefined for one that is drawn to know: a diff that is open, an app.
 */

const gapOf = (el: Element) => px(getComputedStyle(el).rowGap)
const find = (el: Element, slot: string) => el.querySelector(`[data-slot="${slot}"]`)!
/** Undefined as soon as one of them is. */
const sum = (heights: (number | undefined)[]) =>
  heights.reduce<number | undefined>((all, one) => (all === undefined || one === undefined ? undefined : all + one), 0)

/** Without its id and speaker, which do not show. */
type Shown = Partial<Omit<ChatMessage, "id">>

function samplesOf(bot: ChatSpeaker) {
  const view = (shown: Shown) => <MessageView bot={bot} message={{ id: "sample", from: "bot", text: "", ...shown }} />

  /** A bubble's height, by who speaks. */
  const words = (from: ChatMessage["from"]): Sample<(text: string) => number | undefined> => ({
    node: view({ from, text: WORDS }),
    read: (el) => {
      const text = textIn(el)
      const around = heightOf(el) - text.drawn
      return (said) => sum([around, text.height(said)])
    },
  })

  /** What is between a message's time and the message, and between its parts. */
  const frame: Sample<{ time: number; gap: number }> = {
    node: view({ text: "Sample", time: "00:00" }),
    read: (el) => ({
      time: heightOf(el) - heightOf(find(el, "message")),
      gap: gapOf(find(el, "message-content")),
    }),
  }

  const step = { sticker: "doc", text: "Sample" } as const
  const steps: Sample<(count: number) => number> = {
    node: view({ steps: [step, { ...step, text: "Another" }] }),
    read: (el) => {
      const gap = gapOf(find(el, "trace"))
      const one = heightOf(find(el, "trace-line"))
      return (count) => count * one + Math.max(0, count - 1) * gap
    },
  }

  const edits: Sample<(count: number) => number> = {
    node: view({ edits: ["a", "b"].map((path) => ({ path, oldText: "a", newText: "b" })) }),
    read: (el) => {
      const one = heightOf(find(el, "file-diff"))
      const gap = gapOf(find(el, "edit-steps"))
      const around = heightOf(el) - 2 * one - gap
      return (count) => around + count * one + (count - 1) * gap
    },
  }

  const asked = { question: WORDS, detail: WORDS, yes: "Yes", no: "No", onYes: WORDS }
  const answered: Sample<(approval: ChatApproval) => number | undefined> = {
    node: view({ approval: { ...asked, answer: true } }),
    read: (el) => {
      const card = find(el, "confirmation")
      const [head, reply] = [card.children[0]!, card.children[1]!]
      const [mark, column] = [head.children[0]!, head.children[1]!]
      const [question, detail, said] = [textIn(column.children[0]!), textIn(column.children[1]!), textIn(reply)]
      const least = heightOf(mark)
      const gap = gapOf(card)
      const around = heightOf(card) - heightOf(head) - gap - heightOf(reply)
      return (approval) => {
        const top = sum([question.height(approval.question), detail.height(approval.detail)])
        const answer = replyTo(approval)
        return sum([around, top && Math.max(least, top), ...(answer ? [gap, said.height(answer)] : [])])
      }
    },
  }
  /** What a question that waits has below it. */
  const answers: Sample<number> = {
    node: view({ approval: asked }),
    read: (el) => heightOf(find(el, "confirmation-actions")) + gapOf(find(el, "confirmation")),
  }

  const help = { reason: "", until: "", place: "Sample", sticker: "monitor" } as const
  const takeover: Sample<(takeover: ChatTakeover) => number | undefined> = {
    node: view({ takeover: { ...help, task: WORDS, state: "waiting", note: WORDS } }),
    read: readTakeover,
  }

  return {
    mine: words("me"),
    said: words("bot"),
    frame,
    thought: heightSample(view({ thought: { seconds: 1, text: "Sample" } })),
    steps,
    work: heightSample(
      view({ work: { title: "Sample", detail: "Sample", state: "output-available", sticker: "doc" } }),
    ),
    edits,
    answered,
    answers,
    takeover,
  }
}

export const botSamples = samplesOf({ seed: "sample", tone: "blue", head: "soft", accessory: "none" })
/** An agent speaks without bubbles, and has no face. */
export const agentSamples: typeof botSamples = samplesOf({ sticker: "terminal" })

export function messageHeight(
  { message, above }: MessageRow,
  _: number,
  by: Readings<typeof botSamples>,
): number | undefined {
  const { from, text, time, thought, steps, work, app, edits, approval, takeover } = message
  // Beside how long it has waited, its words have as much less room as that is wide.
  if (app || edits?.length === 1 || (approval?.waited && approval.answer === undefined)) return undefined
  const parts = [
    ...(thought ? [by.thought] : []),
    ...(text ? [from === "me" ? by.mine(text) : by.said(text)] : []),
    ...(steps ? [by.steps(steps.length)] : []),
    ...(work ? [by.work] : []),
    ...(edits ? [by.edits(edits.length)] : []),
    ...(approval ? [sum([by.answered(approval), approval.answer === undefined ? by.answers : 0])] : []),
    ...(takeover ? [by.takeover(takeover)] : []),
  ]
  return sum([above, time ? by.frame.time : 0, by.frame.gap * Math.max(0, parts.length - 1), ...parts])
}
