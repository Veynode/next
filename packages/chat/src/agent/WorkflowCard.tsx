import type { WorkflowAgent } from "@veynode/protocol"
import { Button, Spinner } from "@veynode/ui"
import { CheckIcon, XIcon } from "lucide-react"
import { type CSSProperties, use, useState } from "react"

import { spent, useSeconds } from "../parts/Elapsed"
import { useKept } from "../parts/kept"
import { TalkCard, TalkCardFoot } from "../parts/TalkCard"
import { ShowMore } from "./ShowMore"
import type { ToolItem } from "./timeline"
import { type Phase, standingOf, TasksContext } from "./workflow"

/** Of a phase, unless the person wants to see all of them. */
const MOST_AGENTS = 10

/**
 * How a workflow goes, in the place of the call that started it: a row for each phase, with a piece of its strip for each
 * agent. It is as high at its end as it was at its beginning.
 */
export function WorkflowCard({ item }: { item: ToolItem & { workflow: NonNullable<ToolItem["workflow"]> } }) {
  const [open, setOpen] = useKept(`${item.id} open`, false)
  const [stopping, setStopping] = useState(false)
  const tasks = use(TasksContext)
  const task = tasks?.all.find(({ workflow }) => workflow?.toolCallId === item.id)
  const { status, phases, failed, line, since } = standingOf(item.workflow, task?.workflow, tasks !== null)
  const seconds = useSeconds(since)
  const digits = String(Math.max(...phases.map(({ agents }) => agents.length))).length
  const stop = tasks?.onStop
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
              <Mark state={phase.state} />
              <span>{phase.title}</span>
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
        <Button data-wide="" variant="ghost" size="lg" aria-expanded={open} onClick={() => setOpen(!open)}>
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
  const [all, setAll] = useKept(`${id} all`, false)
  const shown = all ? agents : agents.slice(0, MOST_AGENTS)
  return (
    <div data-slot="workflow-agents">
      {shown.map(({ id, label, state, says, took }) => (
        <div key={id} data-slot="workflow-agent">
          <Mark state={state} />
          <span>{label}</span>
          <span>{says}</span>
          <span>{took !== undefined && state !== "running" && spent(Math.round(took / 1000))}</span>
        </div>
      ))}
      {agents.length > MOST_AGENTS && <ShowMore open={all} onOpenChange={setAll} />}
    </div>
  )
}

const NAMES = { waiting: "Not done", running: "Running", done: "Done", failed: "Failed" }

function Mark({ state }: { state: WorkflowAgent["state"] }) {
  return (
    <span data-slot="workflow-mark" data-state={state} role="img" aria-label={NAMES[state]}>
      {state === "done" ? (
        <CheckIcon />
      ) : state === "running" ? (
        <Spinner />
      ) : state === "failed" ? (
        <XIcon />
      ) : (
        <span data-state-dot="idle" />
      )}
    </span>
  )
}
