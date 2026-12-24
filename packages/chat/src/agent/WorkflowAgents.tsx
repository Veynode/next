import type { WorkflowAgent } from "@veynode/protocol"

import { spent } from "../parts/Elapsed"
import { StateMark } from "../parts/StateMark"
import { useSomeAgents } from "./use-some-agents"
import type { Phase } from "./workflow"

/** The agents of a workflow in a dialog, phase after phase, in the rows that the background tasks have. */
export function WorkflowAgents({ id, phases, runs }: { id: string; phases: Phase[]; runs: boolean }) {
  return (
    <div data-slot="task-list" className="-mx-6">
      {phases.map((phase) => (
        <Agents key={phase.id} id={`${id} ${phase.id}`} phase={phase} runs={runs} />
      ))}
    </div>
  )
}

function Agents({ id, phase, runs }: { id: string; phase: Phase; runs: boolean }) {
  const { shown, more } = useSomeAgents(id, phase.agents)
  return (
    <section>
      <h3 data-slot="task-group">
        <span>{phase.title}</span>
        <span>{phase.agents.length > 0 && `${phase.done} of ${phase.agents.length}`}</span>
      </h3>
      <ul>
        {shown.map((agent) => (
          <li key={agent.id} data-slot="task-row" data-state={agent.state}>
            <div>
              <p>{agent.label}</p>
              <p>{lineOf(agent, runs)}</p>
            </div>
            <StateMark state={agent.state} />
          </li>
        ))}
      </ul>
      {more}
    </section>
  )
}

/** There is always something, so a row is as high whatever its agent does. */
function lineOf({ state, says, took }: WorkflowAgent, runs: boolean): string {
  if (state === "done") return took === undefined ? "Done" : spent(Math.round(took / 1000))
  if (state === "failed") return says ?? "Failed"
  if (state === "running") return says ?? "Running"
  return runs ? "Waiting" : "Not done"
}
