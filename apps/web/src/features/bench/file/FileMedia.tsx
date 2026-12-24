import { useQuery } from "@tanstack/react-query"
import type { OverlayComponent } from "@veynode/navigation/react"
import type { FileContent } from "@veynode/protocol"
import { MediaPlayer, MediaViewer, Spinner } from "@veynode/ui"
import { useCallback } from "react"

import { mediaQuery, mediaShareQuery } from "../../../data/media"
import { usePlace } from "../../../data/node"
import { useAppNavigator } from "../../../navigation"
import { splitPath } from "../paths"
import { fileQuery } from "../queries"
import { noPreview } from "./no-preview"

type MediaFile = Extract<FileContent, { kind: "media" }>

/** Shows a video or a sound of a chat on the whole screen, by its path. */
export function useOpenMedia(sessionId: string): (path: string) => void {
  const navigator = useAppNavigator()
  return useCallback(
    (path) => navigator.openOverlay("file-media", { param: `${sessionId}:${path}` }),
    [navigator, sessionId],
  )
}

/** What a player of it needs, while it comes and when it is here. */
function useMedia(sessionId: string, path: string, file: MediaFile | undefined) {
  const about = file ?? { version: "", mimeType: "", bytes: 0 }
  const { data: src, error } = useQuery({ ...mediaQuery(sessionId, path, about), enabled: file !== undefined })
  const { data: share = 0 } = useQuery(mediaShareQuery(sessionId, path, about.version))
  return {
    src,
    name: splitPath(path)[0],
    kind: about.mimeType.startsWith("audio/") ? ("audio" as const) : ("video" as const),
    waiting: error ? error.message : <Loading share={share} />,
  }
}

const Loading = ({ share }: { share: number }) => (
  <span className="flex items-center gap-2 tabular-nums" role="status">
    <Spinner /> {Math.floor(share * 100)}%
  </span>
)

/** One in its tab. */
export function FileMedia({ sessionId, path, file }: { sessionId: string; path: string; file: MediaFile }) {
  return (
    <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-4 p-4 pb-[calc(var(--stack-inset-bottom,0px)+16px)]">
      <MediaPlayer {...useMedia(sessionId, path, file)} />
    </div>
  )
}

/** One on the whole screen. The overlay is about `<session>:<path>`. */
export const FileMediaOverlay: OverlayComponent = ({ overlay, close, closing, onGone }) => {
  const id = overlay.param ?? ""
  const cut = id.indexOf(":")
  const sessionId = id.slice(0, cut)
  const path = id.slice(cut + 1)
  // After a reload it is not known at once on which computer the chat is.
  const enabled = usePlace(sessionId).node.has(sessionId)
  const { data, error } = useQuery({ ...fileQuery(sessionId, path), enabled })
  const { waiting, ...media } = useMedia(sessionId, path, data?.kind === "media" ? data : undefined)
  const why = data ? noPreview(data, path) : error?.message
  return <MediaViewer {...media} waiting={why ?? waiting} onClose={close} closing={closing} onGone={onGone} />
}
