import { Button, Dialog, DialogContent, DialogHeader, DialogTitle } from "@veynode/ui"

import type { GitStatus } from "../git"
import { CommitList } from "./CommitList"
import { mergeHere, rebaseOnto } from "./deeds"

type PullDialogProps = {
  /** Its branch and the one it follows both have commits that the other has not. */
  status: GitStatus
  open: boolean
  onOpenChange: (open: boolean) => void
  run: (request: Promise<unknown>) => void
}

/** How the commits of both come together. */
export function PullDialog({ status, open, onOpenChange, run }: PullDialogProps) {
  const { branch, upstream, ahead, behind, branches, remoteBranches } = status
  // It may follow another one on this computer.
  const isHere = branches.includes(upstream ?? "") && !remoteBranches.includes(upstream ?? "")
  const from = `refs/${isHere ? "heads" : "remotes"}/${upstream}`
  const choose = (pull: () => Promise<void>) => () => {
    onOpenChange(false)
    run(pull())
  }
  return (
    <Dialog open={open} onOpenChange={(to) => onOpenChange(to)}>
      <DialogContent>
        <DialogHeader className="pr-10">
          <DialogTitle className="leading-normal">Pull</DialogTitle>
          <p className="text-sm text-muted-foreground">
            {branch} has {ahead} {ahead === 1 ? "commit" : "commits"} of its own
          </p>
        </DialogHeader>
        <CommitList title={`New on ${upstream}`} of={from} without="HEAD" count={behind} />
        <div className="flex flex-col gap-2">
          <Button size="lg" onClick={choose(() => rebaseOnto(from, status))}>
            <span className="truncate">Rebase onto {upstream}</span>
          </Button>
          <Button variant="secondary" size="lg" onClick={choose(() => mergeHere(from, status))}>
            <span className="truncate">Merge {upstream}</span>
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
