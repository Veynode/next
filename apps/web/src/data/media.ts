import { type QueryClient, QueryObserver, queryOptions, skipToken } from "@tanstack/react-query"

import { MEDIA } from "./blobs"
import { nodes } from "./node"
import { streamOf } from "./streams"

/** `grown`: it is still wanted when more was written at its end meanwhile. */
type MediaFile = { version: string; mimeType: string; bytes: number; grown?: boolean | undefined }

/** How much of it is here, from 0 to 1. `mediaQuery` says so while it loads. */
export const mediaShareQuery = (sessionId: string, path: string, version: string) =>
  queryOptions<number>({ queryKey: ["media-share", sessionId, path, version], queryFn: skipToken, gcTime: 60_000 })

/** All that is in a file on the disk of the chat's computer. */
export async function bringParts(
  client: QueryClient,
  sessionId: string,
  path: string,
  { version, mimeType, bytes, grown }: MediaFile,
  signal: AbortSignal,
): Promise<Blob> {
  const share = mediaShareQuery(sessionId, path, version).queryKey
  const parts: Uint8Array<ArrayBuffer>[] = []
  // One after the other: on a slow line what else is asked has its turn between two of them.
  for (let from = 0; from < bytes;) {
    client.setQueryData(share, from / bytes)
    const part = await nodes.of(sessionId).node.parts.ofFile({ sessionId, path, version, from, grown })
    signal.throwIfAborted()
    if (part.length === 0) throw new Error("This file did not come whole")
    parts.push(part)
    from += part.length
  }
  return new Blob(parts, { type: mimeType })
}

/** The address of a file on the disk of the chat's computer, such as a video, once all of it is here. */
export const mediaQuery = (sessionId: string, path: string, { version, mimeType, bytes, grown }: MediaFile) =>
  queryOptions({
    queryKey: [MEDIA, sessionId, path, version],
    queryFn: async ({ signal, client }) =>
      URL.createObjectURL(await bringParts(client, sessionId, path, { version, mimeType, bytes, grown }, signal)),
    staleTime: Number.POSITIVE_INFINITY,
  })

/** Where a player gets the same as it goes on, without all of it being here. Null: it has to come whole (`streamOf`). */
export const streamQuery = (sessionId: string, path: string, { version, mimeType, bytes }: MediaFile) =>
  queryOptions({
    queryKey: ["stream", sessionId, path, version],
    queryFn: () => streamOf({ sessionId, path, version, mimeType, bytes }),
    // Without a connection too: a player waits for that by itself.
    networkMode: "always",
    // There may be a way the next time.
    staleTime: ({ state }) => (state.data === null ? 0 : Number.POSITIVE_INFINITY),
  })

/** The same for one that is to be saved. It goes on coming when the person looks at something else meanwhile. */
export async function bringFile(
  queries: QueryClient,
  sessionId: string,
  path: string,
  file: MediaFile,
): Promise<string> {
  const query = mediaQuery(sessionId, path, file)
  // It ends when nobody looks at it, as a player that is closed no longer does.
  const leave = new QueryObserver(queries, query).subscribe(() => {})
  try {
    return await queries.fetchQuery(query)
  } finally {
    leave()
  }
}
