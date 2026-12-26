import { useQueries, useQuery } from "@tanstack/react-query"
import type { OverlayComponent } from "@veynode/navigation/react"
import type { FileContent, Size } from "@veynode/protocol"
import { fileSticker, PictureViewer, Spinner, type ViewerPicture } from "@veynode/ui"
import { type MouseEvent, useState } from "react"

import { useAnySession, usePlace } from "../../../data/node"
import { unsent } from "../../../data/unsent"
import { useAppNavigator } from "../../../navigation"
import { Empty } from "../../../shell/Page"
import { splitPath } from "../paths"
import { fileQuery, listingQuery } from "../queries"
import { folderIn, picturesBeside } from "./beside"

type PictureFile = Extract<FileContent, { kind: "picture" }>

export const srcOf = ({ mimeType, data }: PictureFile) => `data:${mimeType};base64,${data}`

/** The one that was pressed last: the same file may be shown in several places. */
let pressed: HTMLElement | undefined

/** What a button with a picture of a file in it has: a press shows it on the whole screen, as one in the chat. */
export function useOpenFilePicture(sessionId: string, path: string, name = splitPath(path)[0]) {
  const navigator = useAppNavigator()
  const id = `${sessionId}:${path}`
  return {
    "data-picture": id,
    "aria-label": `Open the picture: ${name}`,
    onClick: ({ currentTarget }: MouseEvent<HTMLElement>) => {
      // In a link it is that link.
      if (currentTarget.closest("a")) return
      pressed = currentTarget
      navigator.openOverlay("file-picture", { param: id })
    },
  }
}

type FilePictureProps = {
  sessionId: string
  path: string
  src: string
  /** It is as somebody is writing it: on the whole screen would be the one in the file. */
  isDraft?: boolean
}

/** A picture in its tab, all of it. */
export function FilePicture({ sessionId, path, src, isDraft = false }: FilePictureProps) {
  const open = useOpenFilePicture(sessionId, path)
  const [broken, setBroken] = useState<string>()
  // An SVG often says only its shape. As wide as it goes it would have no width in here.
  const [size, setSize] = useState<Size>()
  if (broken === src) return <Empty title="This picture cannot be shown" sticker={fileSticker(path)} state="failed" />
  return (
    <div className="[container-type:size] grid min-h-0 flex-1 place-items-center overflow-hidden p-4 pb-[calc(var(--stack-inset-bottom,0px)+16px)]">
      <button type="button" className="block rounded-lg outline-none" disabled={isDraft} {...open}>
        <img
          src={src}
          alt={path}
          className="block max-h-[100cqh] max-w-[100cqw] rounded-[inherit] object-contain"
          style={size && { width: `min(${size.width}px, 100cqw, ${(100 * size.width) / size.height}cqh)` }}
          onError={() => setBroken(src)}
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
  const navigator = useAppNavigator()
  const id = overlay.param ?? ""
  const cut = id.indexOf(":")
  const sessionId = id.slice(0, cut)
  const path = id.slice(cut + 1)
  // After a reload it is not known at once on which computer the chat is.
  const enabled = usePlace(sessionId).node.has(sessionId)
  const { data: whole, dataUpdatedAt: wholeAt, error } = useQuery({ ...fileQuery(sessionId, path), enabled })
  const { data: chats, dataUpdatedAt: copyAt } = useQuery({ ...fileQuery(sessionId, path, "copy"), enabled: false })
  const copy = chats?.kind === "picture" ? chats : undefined
  // The one in the chat that was pressed is shown until all of it is here. What is may be of a file that has changed since.
  const isWhole = whole && (!copy || whole.version === copy.version || wholeAt >= copyAt)
  const data = isWhole ? whole : copy
  // It is as large from the beginning.
  const size = data?.version === copy?.version ? copy?.of : undefined
  const session = useAnySession(sessionId)
  const folder = session && folderIn(session.cwd, path)
  const { data: listing } = useQuery({
    ...listingQuery(sessionId, [folder ?? ""]),
    enabled: enabled && folder !== undefined,
    // As the folder was when the viewer opened: a list that changes under a swipe loses its place.
    staleTime: Number.POSITIVE_INFINITY,
  })
  const paths = picturesBeside(listing, path)
  const at = paths.indexOf(path)
  // The two beside it come in with a swipe: a copy is enough for that.
  const near = [paths[at - 1], paths[at + 1]].filter((one) => one !== undefined)
  const copies = useQueries({ queries: near.map((one) => ({ ...fileQuery(sessionId, one, "copy"), enabled })) })
  const pictures: ViewerPicture[] = paths.flatMap((one): ViewerPicture[] => {
    const own = { id: `${sessionId}:${one}`, alt: one, name: splitPath(one)[0] }
    if (one === path) {
      if (data?.kind === "picture") return [{ ...own, src: srcOf(data), isCopy: !isWhole, ...size }]
      // What is wrong with it is said in its place.
      return data || error ? [] : [{ ...own, src: undefined }]
    }
    const beside = copies[near.indexOf(one)]
    const file = beside?.data
    if (file?.kind === "picture") return [{ ...own, src: srcOf(file), isCopy: true, ...file.of }]
    return [{ ...own, src: file || beside?.isError ? null : undefined, isCopy: true }]
  })
  const add = (file: File, from: DOMRect) => unsent.addMade(sessionId, file, from)
  // A session that is a terminal has nobody to tell.
  const isTalk = session?.agent !== undefined
  return (
    <PictureViewer
      pictures={pictures}
      first={id}
      empty={data ? "This picture is not there any more" : (error?.message ?? <Spinner />)}
      // After a reload none was pressed. It may be in two tabs, and only one of them in sight.
      thumbOf={() =>
        [pressed, ...document.querySelectorAll<HTMLElement>(`[data-picture="${CSS.escape(id)}"]`)]
          .filter((button) => button?.isConnected && button.dataset.picture === id)
          .map((button) => button?.querySelector("img"))
          .find((img) => img && img.offsetWidth > 0)
      }
      onTurn={(to) => navigator.openOverlay("file-picture", { param: to, replace: true })}
      onAdd={isTalk ? add : undefined}
      marked={isTalk ? { word: "Add to Context", take: (file, _, from) => add(file, from) } : undefined}
      onClose={close}
      closing={closing}
      onGone={onGone}
    />
  )
}
