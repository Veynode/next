import { queryOptions, skipToken } from "@tanstack/react-query"

import { nodes } from "./node"

/** Its data are addresses of Blobs, which go with it (`letGoOfBlobs`). */
export const MEDIA = "media"

type MediaFile = { version: string; mimeType: string; bytes: number }

/** How much of it is here, from 0 to 1. `mediaQuery` says so while it loads. */
export const mediaShareQuery = (sessionId: string, path: string, version: string) =>
  queryOptions<number>({ queryKey: ["media-share", sessionId, path, version], queryFn: skipToken, gcTime: 60_000 })

/** The address of a video or a sound on the disk of the chat's computer, once all of it is here. */
export const mediaQuery = (sessionId: string, path: string, { version, mimeType, bytes }: MediaFile) =>
  queryOptions({
    queryKey: [MEDIA, sessionId, path, version],
    queryFn: async ({ signal, client }) => {
      const share = mediaShareQuery(sessionId, path, version).queryKey
      const parts: Uint8Array<ArrayBuffer>[] = []
      // One after the other: on a slow line what else is asked has its turn between two of them.
      for (let from = 0; from < bytes;) {
        client.setQueryData(share, from / bytes)
        const part = await nodes.of(sessionId).node.parts.ofFile({ sessionId, path, version, from })
        signal.throwIfAborted()
        if (part.length === 0) throw new Error("This file did not come whole")
        parts.push(part)
        from += part.length
      }
      return URL.createObjectURL(new Blob(parts, { type: mimeType }))
    },
    staleTime: Number.POSITIVE_INFINITY,
  })
