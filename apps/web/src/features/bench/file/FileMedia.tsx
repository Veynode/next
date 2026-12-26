import { useQuery, useQueryClient } from "@tanstack/react-query"
import type { OverlayComponent } from "@veynode/navigation/react"
import { MediaPlayer, MediaViewer, Spinner } from "@veynode/ui"
import { useCallback } from "react"

import { mediaQuery, mediaShareQuery, streamQuery } from "../../../data/media"
import { usePlace } from "../../../data/node"
import { didNotCome } from "../../../data/streams"
import { useAppNavigator } from "../../../navigation"
import { splitPath } from "../paths"
import { fileQuery } from "../queries"
import { mediaIn, type MediaFile, noPreview, tooLargeToPlay } from "./no-preview"
import { SaveFile } from "./SaveFile"
import { MOST_SAVED } from "./saved-as"

/** Shows a video or a sound of a chat on the whole screen, by its path. */
export function useOpenMedia(sessionId: string): (path: string) => void {
  const navigator = useAppNavigator()
  return useCallback(
    (path) => navigator.openOverlay("file-media", { param: `${sessionId}:${path}` }),
    [navigator, sessionId],
  )
}

/** What a player of it needs, while it comes and when it is here. */
export function useMedia(sessionId: string, path: string, file: MediaFile | undefined) {
  const about = file ?? { version: "", mimeType: "", bytes: 0 }
  const { data: stream } = useQuery({ ...streamQuery(sessionId, path, about), enabled: file !== undefined })
  const isLarge = about.bytes > MOST_SAVED
  // Only where it cannot come in parts.
  const enabled = stream === null && !isLarge
  const { data: whole, error } = useQuery({ ...mediaQuery(sessionId, path, about), enabled })
  const { data: share = 0 } = useQuery(mediaShareQuery(sessionId, path, about.version))
  const queries = useQueryClient()
  return {
    src: stream ?? whole,
    // It may have been written anew meanwhile: then that version comes in its place.
    onFail: (src: string) => {
      void queries.invalidateQueries({ queryKey: fileQuery(sessionId, path).queryKey })
      return didNotCome(src)
    },
    name: splitPath(path)[0],
    kind: about.mimeType.startsWith("audio/") ? ("audio" as const) : ("video" as const),
    waiting:
      stream === null && isLarge ? tooLargeToPlay(about.mimeType) : error ? error.message : <Loading share={share} />,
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
  const file = data && mediaIn(data, path)
  const { waiting, ...media } = useMedia(sessionId, path, file)
  const why = file ? undefined : data ? noPreview(data, path) : error?.message
  return (
    <MediaViewer
      {...media}
      waiting={why ?? waiting}
      save={file && <SaveFile sessionId={sessionId} path={path} file={file} />}
      onClose={close}
      closing={closing}
      onGone={onGone}
    />
  )
}
