import type { ComingPrompt } from "@veynode/chat/log"
import {
  blockOfText,
  type PromptContent,
  type SessionEvent,
  type SessionState,
  withoutPicture,
} from "@veynode/protocol"

type Block = ComingPrompt["content"][number]

/** What is sent, as the node will have it in the log: until then it is drawn from this. */
export const blocksOf = (prompt: PromptContent[]): Block[] =>
  prompt.map((part): Block => {
    if (part.type === "path") {
      const name = part.path.split(/[/\\]/).at(-1) || part.path
      return { type: "resource_link", uri: "", name }
    }
    if (part.type === "file")
      return { type: "resource_link", uri: "", name: part.name, size: Math.floor((part.data.length * 3) / 4) }
    if (part.type === "text") return blockOfText(part)
    // By its name, as it will be: what is drawn for it stays.
    return withoutPicture(part)
  })

type Shown = { coming: ComingPrompt[]; state: SessionState }

/** Without those that are where they belong by now, or did not arrive. The same one when that changes nothing. */
export function without<T extends Shown>(view: T, isGone: (id: string) => boolean, inQueue = true): T {
  const coming = view.coming.filter(({ id }) => !isGone(id))
  const queue = inQueue ? view.state.queue.filter(({ id }) => !isGone(id)) : view.state.queue
  const isSame = coming.length === view.coming.length && queue.length === view.state.queue.length
  return isSame ? view : { ...view, coming, state: { ...view.state, queue } }
}

export const promptsIn = (entries: SessionEvent[]): Set<string> =>
  new Set(entries.flatMap((entry) => (entry.type === "prompt" && entry.id !== undefined ? [entry.id] : [])))
