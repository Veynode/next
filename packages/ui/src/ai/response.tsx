import { cjk } from "@streamdown/cjk"
import { cn } from "cn"
import { type ComponentProps, createContext, memo, type ReactNode, use } from "react"
import { type ControlsConfig, Streamdown } from "streamdown/core"

import { codeHighlighter } from "../diff/highlight"
import { withFormulas } from "./formulas"
import { rehypePlugins } from "./raw-html"
import { pictureName } from "./response-blocks"
import { ResponseTable } from "./response-table"
import { useMath } from "./use-math"
import { useWideFormulas } from "./wide-formulas"

const plain = { cjk, code: codeHighlighter }
const controls: ControlsConfig = {
  code: { copy: true, download: false },
  mermaid: false,
  image: false,
}

/**
 * Draws a picture in an answer, given its address and its name. Undefined for one that is only a link, as all on the web
 * are: the address is text a model wrote, and may have been made to write, and loading it at once would tell that address
 * whatever is in it, without a click. Keep it the same function.
 */
export type DrawLinked = (address: string, name: string) => ReactNode | undefined

export const DrawLinkedContext = createContext<DrawLinked | null>(null)

function Linked({ src, alt }: ComponentProps<"img">) {
  const draw = use(DrawLinkedContext)
  const address = typeof src === "string" ? src : undefined
  const name = alt || pictureName
  const drawn = address === undefined ? undefined : draw?.(address, name)
  if (drawn === undefined)
    return (
      <a href={address} target="_blank" rel="noreferrer">
        {name}
      </a>
    )
  // What a copy has in its place: see response-table.tsx.
  return (
    <span data-slot="response-picture" data-address={address} data-name={name}>
      {drawn}
    </span>
  )
}

/** Tables are our own, and so is what a picture is. */
const components = {
  img: Linked,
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

/** AI Elements' MessageResponse: an answer in Markdown, with our colours for code and no diagrams. */
export const MessageResponse = memo(({ children, streaming = false, className }: MessageResponseProps) => {
  const written = withFormulas(children, streaming)
  const math = useMath(written.some)
  const plugins = math ? { ...plain, math } : plain
  const response = useWideFormulas(math !== undefined)
  // Without what draws them, formulas are as they were written.
  const text = math ? written.text : children
  return (
    <div ref={response} data-slot="response" className={cn("min-w-0", className)}>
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
        {streaming ? withoutHalfTable(text) : text}
      </Streamdown>
    </div>
  )
})
MessageResponse.displayName = "MessageResponse"
