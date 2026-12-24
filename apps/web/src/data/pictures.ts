import { type QueryClient, queryOptions } from "@tanstack/react-query"
import { copySize } from "@veynode/chat/log"
import { type NamedPicture, namedPictureOf, type PromptContent, withoutPicture } from "@veynode/protocol"

import { MEDIA } from "./media"
import { nodes } from "./node"

const PICTURE = "picture"
/** The queries whose data are addresses of Blobs. */
const BLOBS: unknown[] = [PICTURE, MEDIA]

/**
 * The address of a picture that the node only named, or of a copy as large as it is drawn in the chat. The picture is
 * in a Blob, outside the page's own memory. It goes some time after nobody has shown it (`letGoOfBlobs`).
 */
export const pictureQuery = (sessionId: string, named: NamedPicture, which: "copy" | "whole") =>
  queryOptions({
    queryKey: [PICTURE, sessionId, named.name, which],
    queryFn: async ({ signal }) => {
      const within = which === "copy" ? copySize(named) : undefined
      const parts: Uint8Array<ArrayBuffer>[] = []
      // One after the other: on a slow line what else is asked has its turn between two of them.
      for (let from = 0; ;) {
        const { node } = nodes.of(sessionId)
        const { mimeType, bytes, part } = await node.parts.ofPicture({ sessionId, name: named.name, within, from })
        signal.throwIfAborted()
        parts.push(part)
        from += part.length
        if (from >= bytes || part.length === 0) return URL.createObjectURL(new Blob(parts, { type: mimeType }))
      }
    },
    staleTime: Number.POSITIVE_INFINITY,
    ...(which === "whole" && { gcTime: 10_000 }),
  })

/** What the person has just sent comes back by its name, and is shown at once. */
export function keepSent(queries: QueryClient, sessionId: string, prompt: PromptContent[]): void {
  for (const part of prompt) {
    if (part.type !== "image") continue
    const named = namedPictureOf(withoutPicture(part))
    if (!named) continue
    const { queryKey } = pictureQuery(sessionId, named, "copy")
    if (queries.getQueryData(queryKey)) continue
    // It may be on its way already, for a prompt that was taken back.
    void queries.cancelQueries({ queryKey })
    const blob = new Blob([Uint8Array.fromBase64(part.data)], { type: part.mimeType })
    queries.setQueryData(queryKey, URL.createObjectURL(blob))
  }
}

/** Has a picture, a video or a sound go a while after nobody has shown it, and its Blob with it. */
export function letGoOfBlobs(queries: QueryClient): void {
  for (const kind of BLOBS) queries.setQueryDefaults([kind], { gcTime: 60_000 })
  queries.getQueryCache().subscribe(({ type, query: { queryKey, state } }) => {
    if (type === "removed" && BLOBS.includes(queryKey[0]) && state.data) URL.revokeObjectURL(state.data as string)
  })
}
