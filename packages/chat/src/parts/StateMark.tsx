import type { WorkflowAgent } from "@veynode/protocol"
import { Spinner } from "@veynode/ui"
import { CheckIcon, XIcon } from "lucide-react"

const NAMES = { waiting: "Not done", running: "Running", done: "Done", failed: "Failed" }

/** How work beside the conversation stands. `waiting`: it did not begin, or was stopped before it was done. */
export function StateMark({ state }: { state: WorkflowAgent["state"] }) {
  return (
    <span data-slot="state-mark" data-state={state} role="img" aria-label={NAMES[state]}>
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
