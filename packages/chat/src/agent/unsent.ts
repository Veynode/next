import type { Attachment } from "./attachments"

/** What is in the composer and not sent. */
export type Unsent = {
  text: string
  attached: Attachment[]
  /** The first prompt is on its way: the words stay as they are until its page goes. */
  starting: boolean
  /** So many files are still being read. A photo is made smaller first, which takes a phone its time. */
  reading: number
  /** On its way. It is not shown here any more, and comes back when it does not arrive. */
  sending: Sending[]
}
export type Sending = Pick<Unsent, "text" | "attached">
export const nothingUnsent: Unsent = { text: "", attached: [], starting: false, reading: 0, sending: [] }

/** So many files are not being read any more. What was to go with them may have been emptied since. */
export const readLess = (now: Unsent, by: number): Unsent =>
  now.reading === 0 || by === 0 ? now : { ...now, reading: Math.max(0, now.reading - by) }

/** What was on its way is to be sent again, before what was written since. */
export function sendingBack(now: Unsent, back: Sending[] = now.sending): Unsent {
  if (back.length === 0) return now
  return {
    ...now,
    text: [...back.map(({ text }) => text), now.text].filter(Boolean).join("\n"),
    attached: [...back.flatMap(({ attached }) => attached), ...now.attached],
    sending: now.sending.filter((one) => !back.includes(one)),
  }
}
