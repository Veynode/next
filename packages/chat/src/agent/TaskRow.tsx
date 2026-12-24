import { Button, Sticker } from "@veynode/ui"
import { type ReactNode, useEffect, useState } from "react"

import { spent, useSeconds } from "../parts/Elapsed"
import { StateMark } from "../parts/StateMark"
import { saidOf, type Task } from "./background"

export type TaskActions = {
  /** Undefined: nobody can now. */
  onStop?: ((taskId: string) => Promise<void>) | undefined
  /** One that failed is on the screen, and the node does not know that the person saw it. Keep it the same function. */
  onSee?: (() => void) | undefined
}

/** Something the agent does beside the conversation, or did: what it is, and how it stands. All of them are as high. */
export function TaskRow({
  task,
  agentIcon,
  onStop,
  onSee,
  onOpen,
}: TaskActions & {
  task: Task
  /** The mark of the agent, for those that are agents themselves. */
  agentIcon: ReactNode
  /** Goes to what there is of it in the chat. */
  onOpen?: (() => void) | undefined
}) {
  const { id, kind, workflow, canStop, how, seen } = task
  const { title, state, line, since } = saidOf(task)
  const seconds = useSeconds(since)
  const [stopping, setStopping] = useState(false)
  const isNews = how === "failed" && !seen
  useEffect(() => {
    if (isNews) onSee?.()
  }, [isNews, onSee])
  return (
    <div data-slot="task-row" data-state={state} title={title}>
      <span data-slot="task-icon">
        {kind === "agent" ? (
          agentIcon
        ) : (
          <Sticker kind={workflow ? "workflow" : kind === "command" ? "terminal" : "gear"} size={24} flat={false} />
        )}
      </span>
      <div>
        <p>
          {onOpen ? (
            <button type="button" onClick={onOpen}>
              {title}
            </button>
          ) : (
            title
          )}
        </p>
        <p>{[...line, ...(seconds === undefined ? [] : [spent(seconds)])].join(" · ")}</p>
      </div>
      {state === "running" && canStop && onStop ? (
        <Button
          variant="ghost"
          size="sm"
          disabled={stopping}
          onClick={() => {
            setStopping(true)
            void onStop(id).finally(() => setStopping(false))
          }}
        >
          Stop
        </Button>
      ) : (
        <StateMark state={state} />
      )}
    </div>
  )
}
