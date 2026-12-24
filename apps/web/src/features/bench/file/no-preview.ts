import { type FileContent, mediaType } from "@veynode/protocol"

/** Why nothing is shown of a file. Undefined where something is. */
export function noPreview(file: FileContent, path: string): string | undefined {
  if (file.kind === "missing") return "This file is not there any more"
  if (file.kind !== "other") return undefined
  if (file.why === "format") return "No preview for this file"
  const type = mediaType(path)
  const is = type === undefined ? "picture" : type.startsWith("audio/") ? "sound" : "video"
  return `This ${is} is too large to show`
}
