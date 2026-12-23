import { useQuery } from "@tanstack/react-query"
import type { OverlayComponent } from "@veynode/navigation/react"
import type { FileContent } from "@veynode/protocol"
import { PictureViewer, Spinner } from "@veynode/ui"
import { useMemo, useState } from "react"

import { usePlace } from "../../../data/node"
import { useAppNavigator } from "../../../navigation"
import { splitPath } from "../paths"
import { fileQuery } from "../queries"

type PictureFile = Extract<FileContent, { kind: "picture" }>

const srcOf = ({ mimeType, data }: PictureFile) => `data:${mimeType};base64,${data}`

/** A picture in its tab, all of it. A press shows it on the whole screen, as one in the chat. */
export function FilePicture({ sessionId, path, file }: { sessionId: string; path: string; file: PictureFile }) {
  const navigator = useAppNavigator()
  const id = `${sessionId}:${path}`
  const src = useMemo(() => srcOf(file), [file])
  // An SVG often says only its shape. As wide as it goes it would have no width in here.
  const [size, setSize] = useState<{ width: number; height: number }>()
  return (
    <div className="[container-type:size] grid min-h-0 flex-1 place-items-center overflow-hidden p-4 pb-[calc(var(--stack-inset-bottom,0px)+16px)]">
      <button
        type="button"
        data-picture={id}
        aria-label="Open the picture"
        className="block rounded-lg outline-none"
        onClick={() => navigator.openOverlay("file-picture", { param: id })}
      >
        <img
          src={src}
          alt={path}
          className="block max-h-[100cqh] max-w-[100cqw] rounded-[inherit] object-contain"
          style={size && { width: `min(${size.width}px, 100cqw, ${(100 * size.width) / size.height}cqh)` }}
          onLoad={({ currentTarget: { naturalWidth: width, naturalHeight: height } }) =>
            setSize(width > 0 && height > 0 ? { width, height } : undefined)
          }
        />
      </button>
    </div>
  )
}

/** The picture in a file on the whole screen. The overlay is about `<session>:<path>`. */
export const FilePictureOverlay: OverlayComponent = ({ overlay, close, closing, onGone }) => {
  const id = overlay.param ?? ""
  const cut = id.indexOf(":")
  const sessionId = id.slice(0, cut)
  const path = id.slice(cut + 1)
  // After a reload it is not known at once on which computer the chat is.
  const enabled = usePlace(sessionId).node.has(sessionId)
  const { data, error } = useQuery({ ...fileQuery(sessionId, path), enabled })
  const pictures = useMemo(
    () => (data?.kind === "picture" ? [{ id, src: srcOf(data), alt: path, name: splitPath(path)[0] }] : []),
    [data, id, path],
  )
  return (
    <PictureViewer
      pictures={pictures}
      first={id}
      empty={data ? "This picture is not there any more" : (error?.message ?? <Spinner />)}
      // It may be in two tabs, and only one of them in sight.
      thumbOf={() =>
        [...document.querySelectorAll<HTMLElement>(`[data-picture="${CSS.escape(id)}"] img`)].find(
          (img) => img.offsetWidth > 0,
        )
      }
      onClose={close}
      closing={closing}
      onGone={onGone}
    />
  )
}
