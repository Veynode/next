"use client"

import { useRise } from "../motion"
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "../primitives/collapsible"
import { TraceLine, TraceTitle } from "../primitives/trace"
import { cn } from "cn"
import { cjk } from "@streamdown/cjk"
import { ChevronDownIcon } from "lucide-react"
import { type ComponentProps, memo, type ReactNode } from "react"
import { Streamdown } from "streamdown/core"

import { rehypePlugins } from "./raw-html"

export type ReasoningProps = ComponentProps<typeof Collapsible>

export const Reasoning = ({ className, ...props }: ReasoningProps) => (
  <Collapsible data-slot="reasoning" className={cn("not-prose", className)} {...props} />
)

export type ReasoningTriggerProps = ComponentProps<typeof CollapsibleTrigger> & {
  /** It still thinks: there is a light over the words. */
  isStreaming?: boolean | undefined
  words: string
  /** Who is thinking, before the words. `children` come after them. */
  icon?: ReactNode
}

export const ReasoningTrigger = memo(
  ({ className, isStreaming, words, icon, children, ...props }: ReasoningTriggerProps) => {
    const title = useRise(words)
    return (
      <CollapsibleTrigger
        data-slot="reasoning-trigger"
        className={cn(
          "flex w-fit items-center gap-1 text-muted-foreground text-sm transition-colors outline-none hover:text-foreground",
          className,
        )}
        {...props}
      >
        <TraceLine {...(isStreaming && { status: "running" as const })}>
          {icon}
          <TraceTitle ref={title}>{words}</TraceTitle>
          {children}
        </TraceLine>
        <ChevronDownIcon data-chevron className="size-4" />
      </CollapsibleTrigger>
    )
  },
)

export type ReasoningContentProps = ComponentProps<typeof CollapsibleContent> & {
  children: string
}

// Thinking is prose: CJK line breaking only, no code highlighting, maths or diagrams.
const streamdownPlugins = { cjk }

/** What was thought, without the line that opens to it. */
export const ReasoningText = memo(({ children }: { children: string }) => (
  <Streamdown plugins={streamdownPlugins} rehypePlugins={rehypePlugins}>
    {children}
  </Streamdown>
))

export const ReasoningContent = memo(({ className, children, ...props }: ReasoningContentProps) => (
  <CollapsibleContent
    data-slot="reasoning-content"
    className={cn("mt-2 text-sm leading-relaxed", "text-muted-foreground outline-none", className)}
    {...props}
  >
    <ReasoningText>{children}</ReasoningText>
  </CollapsibleContent>
))

ReasoningTrigger.displayName = "ReasoningTrigger"
ReasoningText.displayName = "ReasoningText"
ReasoningContent.displayName = "ReasoningContent"
