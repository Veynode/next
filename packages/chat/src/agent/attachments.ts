import {
  nameOfSelection,
  type PromptContent,
  readSelection,
  type SentSelection,
  writeSelection,
} from "@veynode/protocol"
import type { StickerKind } from "@veynode/ui"

import { detailOf, stickerOf } from "./prompt-text"
import { PICTURE_BYTES, smaller } from "./smaller"

/** What goes with a prompt besides its words. A text is what was selected in a terminal, a file or the chat. */
export type Attachment = {
  name: string
  size: number
  content: PromptContent
  detail?: string | undefined
  /** Without it, it has the one of a file with its name. */
  sticker?: StickerKind | undefined
}

/** The pictures the models look at. */
export const PICTURE_TYPES = ["image/png", "image/jpeg", "image/gif", "image/webp"]
/** What the node takes in one message is more than this by the third that base64 adds. */
export const MOST_BYTES = 40 * 1000 * 1000

const isPicture = ({ type }: Blob): boolean => PICTURE_TYPES.includes(type)

/** Usually one. A long screenshot goes in several. */
export async function attach(file: File): Promise<Attachment[]> {
  const parts = await smaller(file)
  return Promise.all(
    parts.map((part, i) => attached(part, parts.length > 1 ? `${file.name} (${i + 1} of ${parts.length})` : file.name)),
  )
}

async function attached(sent: Blob, name: string): Promise<Attachment> {
  const { size, type } = sent
  // Fails for a folder that was dropped or pasted: it cannot be read.
  const data = new Uint8Array(await sent.arrayBuffer()).toBase64()
  const picture = isPicture(sent) && size <= PICTURE_BYTES
  return {
    name,
    size,
    content: picture
      ? { type: "image", data, mimeType: type }
      : { type: "file", name, data, ...(type && { mimeType: type }) },
  }
}

/** What was selected in a terminal, a file or the chat, to go with the next prompt. */
export function attachSelection(selection: SentSelection): Attachment {
  const text = writeSelection(selection)
  return {
    name: nameOfSelection(selection),
    size: text.length,
    detail: detailOf(selection),
    content: { type: "text", text },
    sticker: stickerOf(selection),
  }
}

/** A file on the chat's computer, to go with the next prompt. Only its path is sent, so it weighs nothing. */
export const attachPath = (path: string): Attachment => ({
  name: path.split(/[\\/]/).at(-1)!,
  size: 0,
  content: { type: "path", path },
})

/** Puts prompts that were taken back before what is in the composer, each on a line of its own, as Claude Code does. */
export function putBack<T extends { text: string; attached: Attachment[] }>(now: T, prompts: PromptContent[][]): T {
  const words = prompts.map((prompt) =>
    prompt.flatMap((part) => (part.type === "text" && !readSelection(part.text) ? [part.text] : [])).join("\n"),
  )
  const attached = prompts.flat().flatMap((content): Attachment[] => {
    if (content.type === "text") {
      const selection = readSelection(content.text)
      return selection ? [attachSelection(selection)] : []
    }
    if (content.type === "path") return [attachPath(content.path)]
    const size = Math.floor((content.data.length * 3) / 4)
    return [{ name: content.type === "file" ? content.name : "Picture", size, content }]
  })
  return { ...now, text: [...words, now.text].filter(Boolean).join("\n"), attached: [...attached, ...now.attached] }
}

export const weightOf = (attached: Attachment[]): number => attached.reduce((sum, { size }) => sum + size, 0)

/** A size in the words of a file manager. */
export function sizeOf(bytes: number): string {
  if (bytes < 1000) return `${bytes} B`
  return bytes < 999_500 ? `${Math.round(bytes / 1000)} KB` : `${(bytes / 1e6).toFixed(1)} MB`
}
