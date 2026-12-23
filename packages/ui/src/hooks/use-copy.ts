import { useEffect, useState } from "react"

const COPIED_MS = 2000

/** Copies something, and says for a moment that it did. It fails on a page without a clipboard: one not over HTTPS. */
export function useCopy(): [copied: boolean, copy: (content: string | (() => ClipboardItem)) => Promise<void>] {
  const [copied, setCopied] = useState(false)
  useEffect(() => {
    if (!copied) return
    const timer = setTimeout(() => setCopied(false), COPIED_MS)
    return () => clearTimeout(timer)
  }, [copied])
  const copy = async (content: string | (() => ClipboardItem)) => {
    await (typeof content === "string"
      ? navigator.clipboard.writeText(content)
      : navigator.clipboard.write([content()]))
    setCopied(true)
  }
  return [copied, copy]
}
