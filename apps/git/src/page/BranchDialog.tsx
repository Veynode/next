import { Button, Dialog, DialogContent, DialogHeader, DialogTitle, Input, Spinner } from "@veynode/ui"
import { useState } from "react"

import { act } from "./store"

/** A commit or a branch, for Git and for the person. */
export type From = { ref: string; name: string }

type BranchDialogProps = { from?: From | undefined; open: boolean; onOpenChange: (open: boolean) => void }

/** A new branch, from where the folder is now or `from` elsewhere. What is not committed comes along. */
export function BranchDialog({ from, open, onOpenChange }: BranchDialogProps) {
  return (
    <Dialog open={open} onOpenChange={(to) => onOpenChange(to)}>
      <DialogContent>
        <NewBranch from={from} onDone={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  )
}

function NewBranch({ from, onDone }: { from: From | undefined; onDone: () => void }) {
  const [name, setName] = useState("")
  const [error, setError] = useState<string>()
  const [busy, setBusy] = useState(false)
  // A branch's name has no spaces.
  const branch = name.trim().replace(/\s+/g, "-")
  const create = () => {
    if (!branch || busy) return
    setBusy(true)
    setError(undefined)
    act("switch", { branch, create: true, from: from?.ref })
      .then(onDone, (reason: Error) => setError(reason.message))
      .finally(() => setBusy(false))
  }
  return (
    <>
      <DialogHeader className="pr-10">
        <DialogTitle className="leading-normal">New branch</DialogTitle>
        {from && <p className="truncate text-sm text-muted-foreground">From {from.name}</p>}
      </DialogHeader>
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault()
          create()
        }}
      >
        <div data-field="" className="flex flex-col gap-2">
          <Input
            placeholder="Name"
            aria-label="Name"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="done"
            value={name}
            aria-invalid={error !== undefined}
            aria-describedby={error === undefined ? undefined : "branch-error"}
            onChange={(e) => setName(e.target.value)}
          />
          {error !== undefined && (
            <p id="branch-error" className="text-sm text-destructive">
              {error}
            </p>
          )}
        </div>
        <Button type="submit" size="lg" disabled={!branch || busy}>
          {busy && <Spinner />}
          Create
        </Button>
      </form>
    </>
  )
}
