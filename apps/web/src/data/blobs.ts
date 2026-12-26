import type { QueryClient } from "@tanstack/react-query"

/** The queries whose data are addresses of Blobs: of `pictures.ts`, `media.ts` and `posters.ts`, which the first page does without. */
export const PICTURE = "picture"
export const MEDIA = "media"
export const POSTER = "poster"
const BLOBS: unknown[] = [PICTURE, MEDIA, POSTER]

/** Has a picture, a video or a sound go a while after nobody has shown it, and its Blob with it. */
export function letGoOfBlobs(queries: QueryClient): void {
  for (const kind of BLOBS) queries.setQueryDefaults([kind], { gcTime: 60_000 })
  queries.getQueryCache().subscribe(({ type, query: { queryKey, state } }) => {
    if (type === "removed" && BLOBS.includes(queryKey[0]) && state.data) URL.revokeObjectURL(state.data as string)
  })
}
