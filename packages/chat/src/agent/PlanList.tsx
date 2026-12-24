import { QueueItemContent, Spinner } from "@veynode/ui"
import { cn } from "cn"
import { CheckIcon } from "lucide-react"

import type { PlanItem } from "./timeline"

/** The agent's list of what to do, where it stands. */
export function PlanList({ entries, running }: { entries: PlanItem["entries"]; running: boolean }) {
  const done = entries.filter(({ status }) => status === "completed").length
  return (
    <section data-slot="agent-plan" aria-label="Plan">
      <p className="mb-1.5 flex items-baseline gap-2 text-sm font-semibold">
        Plan
        <span className="text-sm font-normal text-muted-foreground tabular-nums">
          {done} of {entries.length}
        </span>
      </p>
      <ol className="flex flex-col gap-1">
        {entries.map(({ content, status }, i) => (
          <li key={i} className="flex items-start gap-2 text-sm">
            <span className="grid h-lh w-3.5 shrink-0 place-items-center text-muted-foreground">
              {status === "completed" ? (
                <CheckIcon className="size-3.5" />
              ) : status === "in_progress" && running ? (
                <Spinner className="size-3.5" />
              ) : (
                <span data-state-dot={status === "in_progress" ? "begun" : "idle"} />
              )}
            </span>
            <QueueItemContent
              completed={status === "completed"}
              className={cn("line-clamp-none min-w-0", status === "in_progress" && "text-foreground")}
            >
              {content}
            </QueueItemContent>
          </li>
        ))}
      </ol>
    </section>
  )
}
