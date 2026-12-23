import type { Attachment } from "./attachments"

/** What is in the composer and not sent. */
export type Unsent = {
  text: string
  attached: Attachment[]
  /** The first prompt is on its way: the words stay as they are until its page goes. */
  starting: boolean
}
export const nothingUnsent: Unsent = { text: "", attached: [], starting: false }
