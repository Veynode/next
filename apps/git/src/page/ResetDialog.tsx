import { Button, Dialog, DialogContent, DialogHeader, DialogTitle } from "@veynode/ui"
import { type ReactNode, useState } from "react"

import type { GitStatus } from "../git"
import { CommitList } from "./CommitList"

/** Where a branch is to end: a commit, or another branch in full, and what the person knows it by. */
export type Goal = { to: string; name: string; onReset: (keeps: boolean) => void }

/** The dialog that asks what becomes of the files when the branch goes to another commit, and what opens it. */
export function useReset(branch: GitStatus["branch"]): [dialog: ReactNode, ask: (goal: Goal) => void] {
  const [goal, setGoal] = useState<Goal>()
  const [open, setOpen] = useState(false)
  const choose = (keeps: boolean) => () => {
    setOpen(false)
    goal?.onReset(keeps)
  }
  const dialog = (
    <Dialog open={open} onOpenChange={(to) => setOpen(to)}>
      <DialogContent>
        {goal && (
          <>
            <DialogHeader className="pr-10">
              <DialogTitle className="truncate leading-normal">Reset {branch}</DialogTitle>
              <p className="truncate text-sm text-muted-foreground">To {goal.name}</p>
            </DialogHeader>
            <CommitList title={`These leave ${branch}`} of="HEAD" without={goal.to} />
            <div className="flex flex-col gap-2">
              <Button variant="secondary" size="lg" onClick={choose(true)}>
                Keep the files as they are
              </Button>
              <Button variant="destructive" size="lg" onClick={choose(false)}>
                Reset the files too
              </Button>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  )
  const ask = (what: Goal) => {
    setGoal(what)
    setOpen(true)
  }
  return [dialog, ask]
}
