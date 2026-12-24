import { CheckIcon, CopyIcon } from "lucide-react"

import { Button } from "../primitives/button"
import { useCopy } from "../primitives/use-copy"

/** Copies a panel's content, from its corner. It shows on hover, and always on a touch screen. */
export function CopyButton({ content }: { content: string | (() => ClipboardItem) }) {
  const [copied, copy] = useCopy()
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon-xs"
      data-slot="copy-button"
      aria-label={copied ? "Copied" : "Copy"}
      onClick={() => void copy(content)}
    >
      {copied ? <CheckIcon /> : <CopyIcon />}
    </Button>
  )
}
