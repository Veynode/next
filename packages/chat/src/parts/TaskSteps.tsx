import { QueueItem, QueueItemContent, QueueItemIndicator } from "@veynode/ui"

import type { TaskStep } from "../model"

/** The steps of a task, the done ones struck through (a Bot's current work). */
export function TaskSteps({ steps, className }: { steps: TaskStep[]; className?: string | undefined }) {
  return (
    <ul data-slot="task-steps" className={["flex w-full flex-col", className].filter(Boolean).join(" ")}>
      {steps.map((step) => (
        <QueueItem key={step.id}>
          <div className="flex items-center gap-2">
            <QueueItemIndicator completed={step.done} />
            <QueueItemContent completed={step.done}>{step.title}</QueueItemContent>
          </div>
        </QueueItem>
      ))}
    </ul>
  )
}
