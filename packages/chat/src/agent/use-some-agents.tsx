import type { WorkflowAgent } from "@veynode/protocol"
import type { ReactNode } from "react"

import { useKept } from "../parts/kept"
import { ShowMore } from "./ShowMore"

/** Of a phase, unless the person wants to see all of them. */
const MOST_AGENTS = 10

/** The agents of a phase that are shown, and the way to the others. */
export function useSomeAgents(id: string, agents: WorkflowAgent[]): { shown: WorkflowAgent[]; more: ReactNode } {
  const [all, setAll] = useKept(`${id} all`, false)
  return {
    shown: all ? agents : agents.slice(0, MOST_AGENTS),
    more: agents.length > MOST_AGENTS && <ShowMore open={all} onOpenChange={setAll} />,
  }
}
