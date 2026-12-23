import { Button, Dialog, DialogContent, DialogHeader, DialogTitle, Spinner } from "@veynode/ui"
import { useEffect, useState } from "react"

import type { GitLog, GitStatus } from "../git"
import { ask } from "./store"
import { whenOf } from "./when"

/** More than these are only counted. */
const MOST = 5

type ForceDialogProps = {
  /** Its branch follows one that has commits it has not. */
  status: GitStatus
  open: boolean
  onOpenChange: (open: boolean) => void
  onForce: () => void
}

/** Before what is here takes the place of what the remote has: which commits go there. */
export function ForceDialog({ status, open, onOpenChange, onForce }: ForceDialogProps) {
  const { upstream, behind } = status
  return (
    <Dialog open={open} onOpenChange={(to) => onOpenChange(to)}>
      <DialogContent>
        <DialogHeader className="pr-10">
          <DialogTitle className="leading-normal">Force push</DialogTitle>
          <p className="text-sm text-muted-foreground">
            Replaces {behind} {behind === 1 ? "commit" : "commits"} on {upstream}
          </p>
        </DialogHeader>
        <Replaced upstream={`refs/remotes/${upstream}`} count={behind} />
        <Button
          variant="destructive"
          size="lg"
          onClick={() => {
            onOpenChange(false)
            onForce()
          }}
        >
          Force push
        </Button>
      </DialogContent>
    </Dialog>
  )
}

function Replaced({ upstream, count }: { upstream: string; count: number }) {
  const [log, setLog] = useState<GitLog | Error>()
  useEffect(() => {
    let here = true
    const keep = (is: GitLog | Error) => here && setLog(is)
    ask<GitLog>("log", { ref: upstream, without: "HEAD", skip: 0, most: MOST }).then(keep, keep)
    return () => {
      here = false
    }
  }, [upstream, count])
  if (!log) return <Spinner className="mx-auto" />
  if (log instanceof Error) return <p className="text-sm text-muted-foreground">{log.message}</p>
  return (
    <ul className="flex flex-col gap-2">
      {log.commits.map(({ hash, subject, author, at }) => (
        <li key={hash} className="flex min-w-0 flex-col">
          <span className="truncate text-sm max-md:text-base">{subject}</span>
          <span className="truncate text-xs text-muted-foreground">
            {author} · {whenOf(at)}
          </span>
        </li>
      ))}
      {count > log.commits.length && (
        <li className="text-xs text-muted-foreground">And {count - log.commits.length} more</li>
      )}
    </ul>
  )
}
