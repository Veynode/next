import { toast } from "@veynode/ui"
import { useState } from "react"

/** For what a press has Git do: whether it is at it, and what went wrong in a toast. */
export function useRun(): [busy: boolean, run: (request: Promise<unknown>) => void] {
  const [busy, setBusy] = useState(false)
  const run = (request: Promise<unknown>) => {
    setBusy(true)
    void request.catch((error: Error) => toast.error(error.message)).finally(() => setBusy(false))
  }
  return [busy, run]
}
