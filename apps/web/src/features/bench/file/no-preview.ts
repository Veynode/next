import { type FileContent, mediaType } from "@veynode/protocol"

/** The page unpacks and reads it, on a phone too. */
const MOST_WORKBOOK = 16 * 1024 * 1024

const isWorkbook = (path: string) => /\.xls[xm]$/i.test(path)

/** Whether it is a spreadsheet that the page reads by itself. An older computer does not say how large it is. */
export const showsWorkbook = (file: FileContent, path: string): boolean =>
  file.kind === "other" && isWorkbook(path) && file.bytes !== undefined && file.bytes <= MOST_WORKBOOK

/** Why nothing is shown of a file. Undefined where something is. */
export function noPreview(file: FileContent, path: string): string | undefined {
  if (file.kind === "missing") return "This file is not there any more"
  if (file.kind !== "other") return undefined
  if (isWorkbook(path) && !showsWorkbook(file, path)) return "This spreadsheet is too large to show"
  if (file.why === "format") return "No preview for this file"
  const type = mediaType(path)
  const is = type === undefined ? "picture" : type.startsWith("audio/") ? "sound" : "video"
  return `This ${is} is too large to show`
}
