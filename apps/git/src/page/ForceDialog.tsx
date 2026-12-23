import { Button, Checkbox, Dialog, DialogContent, DialogHeader, DialogTitle } from "@veynode/ui"
import { useState } from "react"

import type { GitStatus } from "../git"
import { CommitList } from "./CommitList"

type ForceDialogProps = {
  /** Its branch follows one that has commits it has not. */
  status: GitStatus
  open: boolean
  onOpenChange: (open: boolean) => void
  onForce: () => void
}

/** Before what is here takes the place of what the remote has: which commits go there. */
export function ForceDialog({ open, onOpenChange, ...props }: ForceDialogProps) {
  return (
    <Dialog open={open} onOpenChange={(to) => onOpenChange(to)}>
      <DialogContent>
        <Force {...props} onClose={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  )
}

function Force({
  status: { branch, upstream, behind, isMain },
  onForce,
  onClose,
}: Pick<ForceDialogProps, "status" | "onForce"> & { onClose: () => void }) {
  const [sure, setSure] = useState(!isMain)
  return (
    <>
      <DialogHeader className="pr-10">
        <DialogTitle className="leading-normal">Force push</DialogTitle>
        <p className="text-sm text-muted-foreground">
          Replaces {behind} {behind === 1 ? "commit" : "commits"} on {upstream}
        </p>
      </DialogHeader>
      <CommitList of={`refs/remotes/${upstream}`} without="HEAD" count={behind} />
      {isMain && (
        <label className="flex items-center gap-2.5 text-sm">
          <Checkbox checked={sure} onCheckedChange={(to) => setSure(to)} />
          Replace {branch} for everyone
        </label>
      )}
      <Button
        variant="destructive"
        size="lg"
        disabled={!sure}
        onClick={() => {
          onClose()
          onForce()
        }}
      >
        Force push
      </Button>
    </>
  )
}
