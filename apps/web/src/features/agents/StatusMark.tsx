import type { SessionStatus } from "@veynode/protocol"
import { Spinner } from "@veynode/ui"

const words: Record<SessionStatus, string> = { running: "Working", waiting: "Waiting for you", idle: "Done" }

/** What a session does now, as a mark beside its title. */
export function StatusMark({ status }: { status: SessionStatus }) {
  return (
    <span className="grid size-4 flex-none place-items-center" role="img" aria-label={words[status]}>
      {status === "running" ? <Spinner className="size-3.5" /> : <span data-state-dot={status} />}
    </span>
  )
}
