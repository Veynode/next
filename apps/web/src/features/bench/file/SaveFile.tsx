import { useMutation, useMutationState, useQuery, useQueryClient } from "@tanstack/react-query"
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
  const mutationKey = ["file-save", sessionId, path]
  // The version that is on its way: also after the person was in another tab, or the file has changed meanwhile.
  const [coming] = useMutationState({
    filters: { mutationKey, status: "pending" },
    select: ({ state }) => state.variables as string,
  })
  const isComing = coming !== undefined
  const { data: share = 0 } = useQuery(mediaShareQuery(sessionId, path, coming ?? file.version))
  const { mutate } = useMutation({
    mutationKey,
    mutationFn: async (version: string) =>
      file.kind === "picture" ? srcOf(file) : bringFile(queries, sessionId, path, { version, ...whole! }),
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
      <Button variant="outline" size="sm" aria-label={label} disabled={isComing} onClick={() => mutate(file.version)}>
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
      onClick={() => mutate(file.version)}
    >
      {icon} {isComing && file.kind !== "picture" && done}
    </Button>
  )
}
