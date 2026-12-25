import { dateAndTimeOf } from "@veynode/ui"

import type { GitCommit, GitCommitDetail, GitStatus } from "../git"
import { commitDeeds, type Means, shortOf } from "./deeds"
import { Opened } from "./Opened"
import { Refs } from "./Refs"
import type { Given } from "./store"
import { useAsked } from "./use-asked"
import { useRun } from "./use-run"

type CommitPageProps = {
  hash: string
  /** What the list says of it, until all of it is here. */
  known: GitCommit | undefined
  status: GitStatus
  /** The file whose history this is. */
  path: string | undefined
  onAdd: ((files: Given[]) => void) | undefined
  means: Omit<Means, "run">
  onClose: () => void
}

/** One commit over the history. */
export function CommitPage({ hash, known, status, path, onAdd, means, onClose }: CommitPageProps) {
  const detail = useAsked<GitCommitDetail>("show", { commit: hash })
  const [busy, run] = useRun()
  const whole = detail instanceof Error ? undefined : detail
  const commit = known ?? whole
  return (
    <Opened
      name={<span className="font-mono text-muted-foreground">{shortOf(hash)}</span>}
      title={shortOf(hash)}
      label={commit?.subject}
      back="Back to the history"
      side={`commit:${hash}`}
      detail={detail}
      deeds={commit ? commitDeeds(commit, { ...means, run }) : []}
      busy={busy}
      path={path}
      onAdd={onAdd}
      onClose={onClose}
    >
      {commit && (
        <header className="flex flex-col gap-2 px-3 pt-1 pb-3 wrap-anywhere">
          <h1 className="text-base font-semibold">{commit.subject}</h1>
          {whole?.body && <p className="text-sm whitespace-pre-wrap">{whole.body}</p>}
          <p className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-sm text-muted-foreground">
            <span title={whole?.email}>{commit.author}</span>
            <span aria-hidden>·</span>
            {dateAndTimeOf(commit.at)}
            <Refs commit={commit} branch={status.branch} />
          </p>
        </header>
      )}
    </Opened>
  )
}
