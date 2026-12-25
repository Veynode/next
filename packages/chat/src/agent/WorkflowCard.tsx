import { Button } from "@veynode/ui"
import { type CSSProperties, use, useState } from "react"

import { spent, useSeconds } from "../parts/Elapsed"
import { useKept } from "../parts/kept"
import { StateMark } from "../parts/StateMark"
import { TalkCard, TalkCardFoot } from "../parts/TalkCard"
import type { WorkflowItem } from "./timeline"
import { useSomeAgents } from "./use-some-agents"
import { type Phase, TasksContext, useStanding } from "./workflow"

/**
 * How a workflow goes, in the place of the call that started it: a row for each phase, with a piece of its strip for each
 * agent. It is as high at its end as it was at its beginning.
 */
export function WorkflowCard({
  item,
  onSteps,
}: {
  item: WorkflowItem
  /** Its agents are not shown in the card but where this leads, by the id of the call. */
  onSteps?: ((line: string) => void) | undefined
}) {
  const [chosen, setOpen] = useKept(`${item.id} open`, false)
  const open = chosen && !onSteps
  const [stopping, setStopping] = useState(false)
  const { status, phases, failed, line, since, task } = useStanding(item)
  const seconds = useSeconds(since)
  const digits = String(Math.max(...phases.map(({ agents }) => agents.length))).length
  const stop = use(TasksContext)?.onStop
  return (
    <TalkCard
      sticker="workflow"
      failed={failed > 0 || status === "failed"}
      title={<span className="block truncate">{item.workflow.title}</span>}
      detail={
        <span className="block truncate tabular-nums">
          {[...line, ...(seconds === undefined ? [] : [spent(seconds)])].join(" · ")}
        </span>
      }
    >
      <div data-slot="workflow-phases" style={{ "--digits": digits } as CSSProperties}>
        {phases.map((phase) => (
          <div key={phase.id}>
            <div data-slot="workflow-phase" data-state={phase.state}>
              <StateMark state={phase.state} />
              <span data-part="title">{phase.title}</span>
              <span data-slot="workflow-strip" aria-hidden>
                {phase.pieces.map(({ state, size }, i) => (
                  <i key={i} data-state={state} style={size > 1 ? { flexGrow: size } : undefined} />
                ))}
              </span>
              <span>{phase.agents.length > 0 && `${phase.done} of ${phase.agents.length}`}</span>
            </div>
            {open && <Agents id={`${item.id} ${phase.id}`} phase={phase} />}
          </div>
        ))}
      </div>
      <TalkCardFoot>
        <Button
          data-wide=""
          variant="ghost"
          size="lg"
          {...(onSteps
            ? { "aria-haspopup": "dialog", onClick: () => onSteps(item.id) }
            : { "aria-expanded": open, onClick: () => setOpen(!open) })}
        >
          {open ? "Hide agents" : "Show agents"}
        </Button>
        {task?.canStop && status === "running" && stop && (
          <Button
            data-wide=""
            variant="ghost"
            size="lg"
            disabled={stopping}
            onClick={() => {
              setStopping(true)
              void stop(task.id).finally(() => setStopping(false))
            }}
          >
            Stop
          </Button>
        )}
      </TalkCardFoot>
    </TalkCard>
  )
}

function Agents({ id, phase: { agents } }: { id: string; phase: Phase }) {
  const { shown, more } = useSomeAgents(id, agents)
  return (
    <div data-slot="workflow-agents">
      {shown.map(({ id, label, state, says, took }) => (
        <div key={id} data-slot="workflow-agent">
          <StateMark state={state} />
          <span>{label}</span>
          <span data-part="says">{says}</span>
          <span>{took !== undefined && state !== "running" && spent(Math.round(took / 1000))}</span>
        </div>
      ))}
      {more}
    </div>
  )
}
