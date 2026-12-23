import type { GitCommit } from "../git"
import type { From } from "./BranchDialog"
import { commitDeeds, shortOf } from "./deeds"
import { Opened, useDetail } from "./Opened"
import { Refs } from "./Refs"
import type { Given } from "./store"
import { useRun } from "./use-run"
import { momentOf } from "./when"

type CommitPageProps = {
  hash: string
  /** What the list says of it, until all of it is here. */
  known: GitCommit | undefined
  branch: string | null
  /** It is the one the folder is at. */
  isLast: boolean
  /** The file whose history this is. */
  path: string | undefined
  onAdd: ((files: Given[]) => void) | undefined
  onBranch: (from: From) => void
  onClose: () => void
}

/** One commit over the history. */
export function CommitPage({ hash, known, branch, isLast, path, onAdd, onBranch, onClose }: CommitPageProps) {
  const detail = useDetail(hash)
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
      deeds={commit ? commitDeeds(commit, { branch, run, onBranch, isLast }) : []}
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
            {momentOf(commit.at)}
            <Refs commit={commit} branch={branch} />
          </p>
        </header>
      )}
    </Opened>
  )
}
