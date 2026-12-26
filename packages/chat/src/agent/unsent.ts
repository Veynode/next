import type { FarMention, PromptContent } from "@veynode/protocol"

import type { Attachment } from "./attachments"

/** What is in the composer and not sent. */
export type Unsent = {
  text: string
  attached: Attachment[]
  /** What the words name on other computers, which may be called something else until this is sent. */
  named?: FarMention[] | undefined
  /** The first prompt is on its way: the words stay as they are until its page goes. */
  starting: boolean
  /** Files that are still being read. A photo is made smaller first, which takes a phone its time. */
  reading: Reading[]
  /** On its way. It is not shown here any more, and comes back when it does not arrive. */
  sending: Sending[]
}
/** Its file may never come, as one of a cloud that is not on the device. */
export type Reading = {
  name: string
  giveUp: () => void
  /** It takes the place of this one, which is shown until then. */
  to?: Attachment | undefined
}
export type Sending = Pick<Unsent, "text" | "attached" | "named"> & { failed?: true }
export const nothingUnsent: Unsent = { text: "", attached: [], starting: false, reading: [], sending: [] }

/** A file was read. Nobody wants it any more when it was given up, or everything was emptied since. */
export function haveRead(now: Unsent, one: Reading, attached: Attachment[] = []): Unsent {
  if (!now.reading.includes(one)) return now
  const reading = now.reading.filter((other) => other !== one)
  if (one.to && attached.length > 0) return replaced({ ...now, reading }, one.to, attached)
  return { ...now, reading, attached: [...now.attached, ...attached] }
}

/** Others take the place of one. With none it goes, and what was still being read for it. */
export function replaced(now: Unsent, one: Attachment, by: Attachment[] = []): Unsent {
  return {
    ...now,
    attached: now.attached.flatMap((other) => (other === one ? by : [other])),
    // The same object, by which whoever reads it finds it again.
    reading: now.reading.flatMap((other) =>
      other.to !== one ? [other] : by[0] ? [Object.assign(other, { to: by[0] })] : [],
    ),
  }
}

/** What was on its way is to be sent again, before what was written since. */
export function sendingBack(now: Unsent): Unsent {
  if (now.sending.length === 0) return now
  const named = [...now.sending, now].flatMap((one) => one.named ?? [])
  return {
    ...now,
    text: [...now.sending.map(({ text }) => text), now.text].filter(Boolean).join("\n"),
    attached: [...now.sending.flatMap(({ attached }) => attached), ...now.attached],
    ...(named.length > 0 && { named }),
    sending: [],
  }
}

/** One has arrived, or did not. Several that failed come back together, in the order they were written. */
export function haveSent(now: Unsent, one: Sending, arrived: boolean): Unsent {
  // Everything was emptied since: somebody else may sit here now.
  if (!now.sending.includes(one)) return now
  const sending = now.sending.flatMap((other): Sending[] =>
    other !== one ? [other] : arrived ? [] : [{ ...one, failed: true }],
  )
  return sending.every(({ failed }) => failed) ? sendingBack({ ...now, sending }) : { ...now, sending }
}

/** What the agent is told with it. */
export const promptOf = ({ text, attached, named = [] }: Omit<Sending, "failed">): PromptContent[] => [
  ...(text ? [{ type: "text" as const, text, ...(named.length > 0 && { mentions: named }) }] : []),
  ...attached.flatMap(({ content, pictures = [] }) => [content, ...pictures]),
]

/** Sends what is in the composer, which is empty from then on. It is there again when it did not arrive. */
export async function sendAll(
  change: (change: (now: Unsent) => Unsent) => void,
  sent: Sending,
  send: () => Promise<unknown>,
): Promise<void> {
  change((now) => ({ ...nothingUnsent, sending: [...now.sending, sent] }))
  try {
    await send()
  } catch (error) {
    change((now) => haveSent(now, sent, false))
    throw error
  }
  change((now) => haveSent(now, sent, true))
}
