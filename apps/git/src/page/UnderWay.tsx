import { Button, Dialog, DialogContent, DialogHeader, DialogTitle, Spinner, toast } from "@veynode/ui"
import { useState } from "react"

import { type GitUnderWay, TAKES_ALONG } from "../git"
import { act } from "./store"
import { useRun } from "./use-run"

const names: Record<GitUnderWay["what"], { what: string; says: (sides: GitUnderWay) => string }> = {
  merge: { what: "merge", says: ({ ours, theirs }) => `Merging ${theirs} into ${ours}` },
  rebase: { what: "rebase", says: ({ ours, theirs }) => `Rebasing ${theirs} onto ${ours}` },
  "cherry-pick": { what: "cherry-pick", says: ({ ours, theirs }) => `Cherry-picking ${theirs} to ${ours}` },
  revert: { what: "revert", says: ({ theirs }) => `Reverting ${theirs.replace(/^before /, "")}` },
}

/** What was begun and waits for the person: how far it is, and how it goes on. */
export function UnderWay({ conflicts, ...sides }: GitUnderWay & { conflicts: number }) {
  const [busy, run] = useRun()
  const [asked, setAsked] = useState(false)
  const { what, says } = names[sides.what]
  const abort = (sure: boolean) =>
    run(
      act("go_on", { how: "abort", sure }).catch((error: Error) => {
        if (!error.message.startsWith(TAKES_ALONG)) throw error
        toast.offer(error.message, "Abort anyway", () => abort(true))
      }),
    )
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-2xl bg-(--surface) py-2 pr-2 pl-4 text-sm">
      <div className="min-w-40 flex-1">
        <p className="font-medium wrap-anywhere">{says(sides)}</p>
        <p className="text-muted-foreground">
          {conflicts === 0 ? "No conflicts left" : `${conflicts} ${conflicts === 1 ? "file" : "files"} in conflict`}
        </p>
      </div>
      <div className="ml-auto flex gap-1.5">
        <Button variant="ghost" size="sm" disabled={busy} onClick={() => setAsked(true)}>
          Abort
        </Button>
        <Button size="sm" disabled={busy || conflicts > 0} onClick={() => run(act("go_on", { how: "continue" }))}>
          {busy && <Spinner />}
          Continue
        </Button>
      </div>
      <Dialog open={asked} onOpenChange={(to) => setAsked(to)}>
        <DialogContent>
          <DialogHeader className="pr-10">
            <DialogTitle className="leading-normal">Abort the {what}</DialogTitle>
            <p className="text-sm text-muted-foreground">
              The files go back to how they were before it. What you resolved is lost.
            </p>
          </DialogHeader>
          <Button
            variant="destructive"
            size="lg"
            onClick={() => {
              setAsked(false)
              abort(false)
            }}
          >
            Abort {what}
          </Button>
        </DialogContent>
      </Dialog>
    </div>
  )
}
