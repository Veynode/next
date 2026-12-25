import { useIsMutating, useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { sizeOf } from "@veynode/chat/log"
import type { FileContent } from "@veynode/protocol"
import { Button, saveFile, sharesFile, Spinner } from "@veynode/ui"
import { DownloadIcon, ShareIcon } from "lucide-react"

import { bringFile, mediaShareQuery } from "../../../data/media"
import { splitPath } from "../paths"
import { srcOf } from "./FilePicture"
import { savedAs, tooLarge } from "./saved-as"

type SaveFileProps = {
  sessionId: string
  path: string
  file: FileContent
  /** With its word: there is nothing else to do with the file. */
  isMain?: boolean
}

/** Saves a file of the chat's computer on this device. Nothing where that is not possible. */
export function SaveFile({ sessionId, path, file, isMain = false }: SaveFileProps) {
  const queries = useQueryClient()
  const name = splitPath(path)[0]
  const whole = savedAs(file)
  const mutationKey = ["file-save", sessionId, path, file.version]
  // Also after the person was in another tab meanwhile.
  const isComing = useIsMutating({ mutationKey }) > 0
  const { data: share = 0 } = useQuery(mediaShareQuery(sessionId, path, file.version))
  const { mutate } = useMutation({
    mutationKey,
    mutationFn: async () =>
      file.kind === "picture" ? srcOf(file) : bringFile(queries, sessionId, path, { version: file.version, ...whole! }),
    // It does not wait for the sheet: until that is closed the file would still seem to be on its way.
    onSuccess: (src) => void saveFile({ src, name }),
  })
  if (!whole || tooLarge(file)) return null
  const shares = sharesFile(name, whole.mimeType)
  const label = shares ? "Share" : "Save"
  const icon = isComing ? <Spinner /> : shares ? <ShareIcon /> : <DownloadIcon />
  const done = <span className="tabular-nums">{Math.floor(share * 100)}%</span>
  if (isMain)
    return (
      <Button variant="outline" size="sm" aria-label={label} disabled={isComing} onClick={() => mutate()}>
        {icon} {isComing ? done : `${label} ${sizeOf(whole.bytes)}`}
      </Button>
    )
  return (
    <Button
      variant="ghost"
      size={isComing ? "sm" : "icon-sm"}
      aria-label={label}
      title={label}
      disabled={isComing}
      onClick={() => mutate()}
    >
      {icon} {isComing && file.kind !== "picture" && done}
    </Button>
  )
}
