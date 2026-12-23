import { linkedFile } from "@veynode/protocol"
import type { MouseEvent } from "react"

/** For `onClickCapture` around Markdown: a link to a file opens that file, not an address of this app. */
export const followLinks = (onFile: (path: string) => void) => (e: MouseEvent) => {
  const href = (e.target as Element).closest("a")?.getAttribute("href")
  const path = href && linkedFile(href)
  if (!path) return
  e.preventDefault()
  onFile(path)
}
