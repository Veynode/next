import { cjk } from "@streamdown/cjk"
import { cn } from "cn"
import { type ComponentProps, memo } from "react"
import { type ControlsConfig, Streamdown } from "streamdown/core"

import { codeHighlighter } from "../diff/highlight"
import { rehypePlugins } from "./raw-html"
import { pictureName } from "./response-blocks"
import { ResponseTable } from "./response-table"

const plugins = { cjk, code: codeHighlighter }
const controls: ControlsConfig = {
  code: { copy: true, download: false },
  mermaid: false,
  image: false,
}

/**
 * Tables are our own. A picture in an answer is a link to it. Its address is text a model wrote, and may have been made to
 * write: loading it at once would tell that address whatever is in it, without a click.
 */
const components = {
  img: ({ src, alt }: ComponentProps<"img">) => (
    <a href={typeof src === "string" ? src : undefined} target="_blank" rel="noreferrer">
      {alt || pictureName}
    </a>
  ),
  table: ({ children }: ComponentProps<"table">) => <ResponseTable>{children}</ResponseTable>,
}

export type MessageResponseProps = {
  /** Markdown, whole or as far as it has come. */
  children: string
  /** More is coming: what is still open (a fence, a bold word) is drawn as if it were closed. */
  streaming?: boolean | undefined
  className?: string | undefined
}

/** A table is one from its second line on. Its first waits for that, or it would show as words with bars between them. */
function withoutHalfTable(text: string): string {
  const head = /(?:^|\n)\|[^\n]*(?:\n[ |:-]*)?$/.exec(text)
  if (!head) return text
  const before = text.slice(0, head.index)
  const inTable = /(?:^|\n)\|[^\n]*$/.test(before)
  const inCode = (before.match(/^ *(?:```|~~~)/gm)?.length ?? 0) % 2 === 1
  return inTable || inCode ? text : before
}

/** AI Elements' MessageResponse: an answer in Markdown, with our colours for code and no maths or diagrams. */
export const MessageResponse = memo(({ children, streaming = false, className }: MessageResponseProps) => (
  <div data-slot="response" className={cn("min-w-0", className)}>
    <Streamdown
      // Not "static" at the end: that draws all of it anew, a little apart from where it was.
      mode="streaming"
      parseIncompleteMarkdown={streaming}
      isAnimating={streaming}
      plugins={plugins}
      rehypePlugins={rehypePlugins}
      controls={controls}
      components={components}
      linkSafety={{ enabled: false }}
      lineNumbers={false}
    >
      {streaming ? withoutHalfTable(children) : children}
    </Streamdown>
  </div>
))
MessageResponse.displayName = "MessageResponse"
