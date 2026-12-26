import type { FileContent } from "@veynode/protocol"

const TYPE = "image/svg+xml"
/** As of any other text: the lines of a longer one are too much for a phone. */
const MOST_BYTES = 1024 * 1024

export const isSvg = (path: string): boolean => /\.svg$/i.test(path)

/** An SVG as the text it is. Any other file is as it was, and so is one that is too long or no UTF-8. */
export function asText(file: FileContent): FileContent {
  if (file.kind !== "picture" || file.mimeType !== TYPE || file.data.length > (MOST_BYTES / 3) * 4) return file
  const bytes = Uint8Array.fromBase64(file.data)
  try {
    const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes)
    const { version, edit } = file
    return { kind: "text", version, text, cut: false, bytes: bytes.length, ...(edit && { edit }) }
  } catch {
    return file
  }
}

/** The other way round: what `file/read` would say of a text that was written there. */
export const asRead = (path: string, file: Extract<FileContent, { kind: "text" }>): FileContent =>
  isSvg(path) ? { kind: "picture", version: file.version, mimeType: TYPE, data: dataOf(file.text), edit: true } : file

export const svgSrc = (text: string): string => `data:${TYPE};base64,${dataOf(text)}`

const dataOf = (text: string) => new TextEncoder().encode(text).toBase64()
