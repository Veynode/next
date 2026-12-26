import { type FileContent, mediaType } from "@veynode/protocol"

/** The page unpacks and reads it, on a phone too. */
const MOST_WORKBOOK = 16 * 1024 * 1024

const isWorkbook = (path: string) => /\.xls[xm]$/i.test(path)

/** Whether it is a spreadsheet that the page reads by itself. An older computer does not say how large it is. */
export const showsWorkbook = (file: FileContent, path: string): boolean =>
  file.kind === "other" && isWorkbook(path) && file.bytes !== undefined && file.bytes <= MOST_WORKBOOK

export type MediaFile = Extract<FileContent, { kind: "media" }>

/** A video or a sound in it. The node calls a large one `other`, which it is for a page that needs all of it at once. */
export function mediaIn(file: FileContent, path: string): MediaFile | undefined {
  if (file.kind === "media") return file
  const mimeType = mediaType(path)
  if (file.kind !== "other" || file.why !== "size" || file.bytes === undefined || mimeType === undefined)
    return undefined
  return { kind: "media", version: file.version, mimeType, bytes: file.bytes }
}

/** Why nothing is shown of a file. Undefined where something is. */
export function noPreview(file: FileContent, path: string): string | undefined {
  if (file.kind === "missing") return "This file is not there any more"
  if (file.kind !== "other") return undefined
  if (isWorkbook(path) && !showsWorkbook(file, path)) return "This spreadsheet is too large to show"
  if (file.why === "format") return "No preview for this file"
  const type = mediaType(path)
  return type === undefined ? "This picture is too large to show" : tooLargeToPlay(type)
}

export const tooLargeToPlay = (mimeType: string): string =>
  `This ${mimeType.startsWith("audio/") ? "sound" : "video"} is too large to show`
