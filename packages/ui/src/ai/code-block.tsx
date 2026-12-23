import { cn } from "cn"

import { type Token, tokensOf, useHighlightedSides } from "../diff/highlight"
import { CopyButton } from "./copy-button"

export type CodeBlockProps = {
  code: string
  /** Its language, as a file extension: "sh", "ts". */
  language: string
  /** What it is, for a screen reader. */
  label: string
  className?: string | undefined
}

/** Code to read whole and to copy: long lines wrap. Plain until its colours have loaded. */
export function CodeBlock({ code, language, label, className }: CodeBlockProps) {
  const coloured = useHighlightedSides(`.${language}`, undefined, code)?.new
  const tokens =
    coloured &&
    Array.from(coloured.starts, (_, i): Token[] => tokensOf(coloured, i) ?? []).flatMap((line, i): Token[] =>
      i > 0 ? [{ content: "\n" }, ...line] : line,
    )
  // Tokens that do not spell the code are of what it was before.
  const fits = tokens?.map((token) => token.content).join("") === code
  return (
    <div data-slot="code-block" className={cn("relative", className)}>
      <pre tabIndex={0} role="group" aria-label={label}>
        {tokens && fits
          ? tokens.map((token, i) => (
              <span key={i} style={{ color: token.color }}>
                {token.content}
              </span>
            ))
          : code}
      </pre>
      <CopyButton content={code} />
    </div>
  )
}
