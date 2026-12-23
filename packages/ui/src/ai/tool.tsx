"use client"

import { Badge } from "../primitives/badge"
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "../primitives/collapsible"
import { cn } from "cn"
import type { ToolState } from "./types"
import { CheckIcon, ChevronDownIcon, WrenchIcon, XIcon } from "lucide-react"
import { Spinner } from "../primitives/spinner"
import type { ComponentProps, ReactNode } from "react"

export type ToolProps = ComponentProps<typeof Collapsible>

export const Tool = ({ className, ...props }: ToolProps) => (
  <Collapsible data-slot="tool" className={cn("group not-prose w-full", className)} {...props} />
)

export type ToolHeaderProps = {
  /** What the step is, said as the Bot would ("Filled in november-expenses.xlsx"). */
  title: string
  state: ToolState
  className?: string | undefined
  /** The step's own sticker in place of the wrench. */
  icon?: ReactNode
}

const statusLabels: Record<ToolState, string> = {
  "approval-requested": "Waiting for you",
  "approval-responded": "Answered",
  "input-available": "Working",
  "input-streaming": "Preparing",
  "output-available": "Done",
  "output-denied": "Declined",
  "output-error": "Failed",
}

const statusIcons: Record<ToolState, ReactNode> = {
  "approval-requested": <span data-state-dot="waiting" />,
  "approval-responded": <CheckIcon className="size-3" />,
  "input-available": <Spinner className="size-3" />,
  "input-streaming": <span data-state-dot="idle" />,
  "output-available": <CheckIcon className="size-3" />,
  "output-denied": <XIcon className="size-3" />,
  "output-error": <XIcon className="size-3" />,
}

const getStatusBadge = (status: ToolState) => (
  <Badge data-slot="tool-status" data-status={status} className="gap-1" variant="secondary">
    {statusIcons[status]}
    {statusLabels[status]}
  </Badge>
)

export const ToolHeader = ({ className, title, state, icon, ...props }: ToolHeaderProps) => {
  return (
    <CollapsibleTrigger
      data-slot="tool-header"
      className={cn("flex w-full items-center justify-between gap-3 px-3 py-2.5", className)}
      {...props}
    >
      <div className="flex min-w-0 items-center gap-2">
        {icon ?? <WrenchIcon className="size-4 text-muted-foreground" />}
        <span className="truncate font-medium text-sm">{title}</span>
        {getStatusBadge(state)}
      </div>
      <ChevronDownIcon data-chevron className="size-4 shrink-0 text-muted-foreground" />
    </CollapsibleTrigger>
  )
}

export type ToolContentProps = ComponentProps<typeof CollapsibleContent>

export const ToolContent = ({ className, children, ...props }: ToolContentProps) => (
  <CollapsibleContent data-slot="tool-content" className="outline-none" {...props}>
    <div className={cn("space-y-3 px-3 pb-3 text-sm", className)}>{children}</div>
  </CollapsibleContent>
)
