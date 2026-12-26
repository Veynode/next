import type { FileContent } from "@veynode/protocol"

/** A page has all of it in memory, a phone's too. */
export const MOST_SAVED = 64 * 1024 * 1024

/** What of a file is saved. Undefined: there is none, or its computer has a version that does not say. */
export function savedAs(file: FileContent): { bytes: number; mimeType: string; grown?: boolean } | undefined {
  if (file.kind === "missing" || file.kind === "media") return file.kind === "media" ? file : undefined
  if (file.kind === "picture") return { bytes: Math.floor((file.data.length * 3) / 4), mimeType: file.mimeType }
  if (file.bytes === undefined) return undefined
  // A log is written to all the time. Any other kind would be broken by parts of two versions.
  if (file.kind === "text") return { bytes: file.bytes, mimeType: "text/plain", grown: true }
  return { bytes: file.bytes, mimeType: file.mimeType ?? "" }
}

/** What there is to say of a file that is too large to save. */
export const tooLarge = (file: FileContent): string | undefined =>
  (savedAs(file)?.bytes ?? 0) > MOST_SAVED ? "Files up to 64 MB can be saved here" : undefined
