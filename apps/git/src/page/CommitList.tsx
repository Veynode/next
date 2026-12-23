import { Spinner } from "@veynode/ui"
import { useEffect, useState } from "react"

import type { GitLog } from "../git"
import { ask } from "./store"
import { whenOf } from "./when"

/** More than these are not listed. */
const MOST = 5

type CommitListProps = {
  /** Above them. */
  title?: string
  /** `HEAD` or a branch in full, and what has the commits too that are not meant: one of these, or a commit. */
  of: string
  without: string
  /** How many there are, where that is known. */
  count?: number
}

/** In a dialog: the commits that something is about to happen to. */
export function CommitList({ title, of, without, count }: CommitListProps) {
  const [log, setLog] = useState<GitLog | Error>()
  useEffect(() => {
    let here = true
    const keep = (is: GitLog | Error) => here && setLog(is)
    ask<GitLog>("log", { ref: of, without, skip: 0, most: MOST }).then(keep, keep)
    return () => {
      here = false
    }
  }, [of, without, count])
  if (!log) return <Spinner className="mx-auto" />
  if (log instanceof Error) return <p className="text-sm text-muted-foreground">{log.message}</p>
  if (log.commits.length === 0) return null
  return (
    <ul className="flex flex-col gap-2">
      {title !== undefined && <li className="text-sm font-medium">{title}</li>}
      {log.commits.map(({ hash, subject, author, at }) => (
        <li key={hash} className="flex min-w-0 flex-col">
          <span className="truncate text-sm max-md:text-base">{subject}</span>
          <span className="truncate text-xs text-muted-foreground">
            {author} · {whenOf(at)}
          </span>
        </li>
      ))}
      {log.more && (
        <li className="text-xs text-muted-foreground">
          {count === undefined ? "And others" : `And ${count - log.commits.length} more`}
        </li>
      )}
    </ul>
  )
}
