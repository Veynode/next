"use client"

import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "../primitives/collapsible"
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

export type ReasoningTriggerProps = Omit<ComponentProps<typeof CollapsibleTrigger>, "children"> & {
  isStreaming?: boolean | undefined
  /** How many seconds it thought. */
  duration: number
  /** Who is thinking, before the words. */
  icon?: ReactNode
}

export const ReasoningTrigger = memo(({ className, isStreaming, duration, icon, ...props }: ReasoningTriggerProps) => (
  <CollapsibleTrigger
    data-slot="reasoning-trigger"
    className={cn(
      "flex w-fit items-center gap-2 text-muted-foreground text-sm transition-colors outline-none hover:text-foreground",
      className,
    )}
    {...props}
  >
    {icon}
    {isStreaming ? (
      <p data-slot="shimmer">Thinking…</p>
    ) : (
      <p>
        Thought for {duration} {duration === 1 ? "second" : "seconds"}
      </p>
    )}
    <ChevronDownIcon data-chevron className="size-4" />
  </CollapsibleTrigger>
))

export type ReasoningContentProps = ComponentProps<typeof CollapsibleContent> & {
  children: string
}

// Thinking is prose: CJK line breaking only, no code highlighting, maths or diagrams.
const streamdownPlugins = { cjk }

export const ReasoningContent = memo(({ className, children, ...props }: ReasoningContentProps) => (
  <CollapsibleContent
    data-slot="reasoning-content"
    className={cn("mt-2 text-sm leading-relaxed", "text-muted-foreground outline-none", className)}
    {...props}
  >
    <Streamdown plugins={streamdownPlugins} rehypePlugins={rehypePlugins}>
      {children}
    </Streamdown>
  </CollapsibleContent>
))

ReasoningTrigger.displayName = "ReasoningTrigger"
ReasoningContent.displayName = "ReasoningContent"
