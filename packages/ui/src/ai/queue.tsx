import { cn } from "cn"
import type { ComponentProps } from "react"

export type QueueItemProps = ComponentProps<"li">

export const QueueItem = ({ className, ...props }: QueueItemProps) => (
  <li
    data-slot="queue-item"
    className={cn(
      "group flex flex-col gap-1 rounded-md px-2 py-1.5 text-sm transition-colors hover:bg-muted",
      className,
    )}
    {...props}
  />
)

export type QueueItemIndicatorProps = ComponentProps<"span"> & {
  completed?: boolean
}

export const QueueItemIndicator = ({ completed = false, className, ...props }: QueueItemIndicatorProps) => (
  <span
    className={cn(
      "mt-0.5 inline-block size-2.5 rounded-full border",
      completed ? "border-muted-foreground/20 bg-muted-foreground/10" : "border-muted-foreground/50",
      className,
    )}
    {...props}
  />
)

export type QueueItemContentProps = ComponentProps<"span"> & {
  completed?: boolean
}

export const QueueItemContent = ({ completed = false, className, ...props }: QueueItemContentProps) => (
  <span
    className={cn(
      "line-clamp-1 grow break-words",
      completed ? "text-muted-foreground/50 line-through" : "text-muted-foreground",
      className,
    )}
    {...props}
  />
)
