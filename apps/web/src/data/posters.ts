import { queryOptions } from "@tanstack/react-query"

import { POSTER } from "./blobs"
import { didNotCome, streamOf } from "./streams"

/** In px: twice what it is drawn at. */
const MOST_WIDTH = 960
/** Of a video with a lot in each second, the picture is from so early that about this much is read for it. */
const MOST_READ = 2 * 1024 * 1024
/** A browser that cannot read a video does not always say so. */
const MOST_MS = 90_000

export class NoPoster extends Error {
  /** `failed`: the file did not come, which may go better the next time. `format`: the browser cannot draw it. */
  readonly why: "failed" | "format"

  constructor(why: "failed" | "format") {
    super(why)
    this.why = why
  }
}

/**
 * The address of a picture out of a video on the disk of the chat's computer. The browser draws it from the few parts of
 * the file that it needs for that. Null where it cannot have parts: all of the file is too much for one picture.
 */
export const posterQuery = (
  sessionId: string,
  path: string,
  file: { version: string; mimeType: string; bytes: number },
) =>
  queryOptions({
    queryKey: [POSTER, sessionId, path, file.version],
    queryFn: async () => {
      const src = await streamOf({ sessionId, path, ...file })
      if (src === null) return null
      try {
        return URL.createObjectURL(await oneByOne(() => pictureOf(src, file.bytes)))
      } catch {
        throw new NoPoster(didNotCome(src) ? "failed" : "format")
      }
    },
    staleTime: ({ state }) => (state.data === null ? 0 : Number.POSITIVE_INFINITY),
    // It is small, and was some work.
    gcTime: 30 * 60_000,
    networkMode: "always",
    // One that failed: it may have been for the connection.
    refetchOnReconnect: true,
    retry: false,
    retryOnMount: false,
  })

/** A phone reads only a few videos at once, and one that the person plays comes first. */
let last: Promise<unknown> = Promise.resolve()
function oneByOne<T>(work: () => Promise<T>): Promise<T> {
  const next = last.then(work, work)
  last = next.catch(() => {})
  return next
}

async function pictureOf(src: string, bytes: number): Promise<Blob> {
  const video = document.createElement("video")
  const until = (event: string) =>
    new Promise<void>((resolve, reject) => {
      video.addEventListener(event, () => resolve(), { once: true })
      video.addEventListener("error", () => reject(new Error("This browser cannot read this video")), { once: true })
      setTimeout(() => reject(new Error("No picture came")), MOST_MS)
    })
  video.muted = true
  video.playsInline = true
  video.preload = "metadata"
  try {
    const isRead = until("loadedmetadata")
    video.src = src
    await isRead
    const { videoWidth, videoHeight, duration } = video
    if (!videoWidth) throw new Error("There are no pictures in it that this browser knows")
    const isThere = until("seeked")
    // The very first is often black, or an empty page.
    const long = Number.isFinite(duration) ? duration : 0
    video.currentTime = Math.min(1, long / 4, (long * MOST_READ) / bytes)
    await isThere
    const scale = Math.min(1, MOST_WIDTH / videoWidth)
    const canvas = document.createElement("canvas")
    canvas.width = Math.round(videoWidth * scale)
    canvas.height = Math.round(videoHeight * scale)
    canvas.getContext("2d")!.drawImage(video, 0, 0, canvas.width, canvas.height)
    return await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("No picture came"))), "image/jpeg", 0.8),
    )
  } finally {
    // It goes on loading otherwise.
    video.removeAttribute("src")
    video.load()
  }
}
