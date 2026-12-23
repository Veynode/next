import type { GitComparison, GitStatus } from "../git"
import { branchDeeds, nameOf } from "./deeds"
import type { Naming } from "./NameDialog"
import { Opened } from "./Opened"
import type { Given } from "./store"
import { useAsked } from "./use-asked"
import { useRun } from "./use-run"

type ComparePageProps = {
  /** The other branch, in full. */
  branch: string
  status: GitStatus
  onAdd: ((files: Given[]) => void) | undefined
  onName: (naming: Naming) => void
  onClose: () => void
}

const countOf = (count: number) => `${count} ${count === 1 ? "commit" : "commits"}`

/** What another branch has that this one has not, over the history: what a merge would bring. */
export function ComparePage({ branch, status, onAdd, onName, onClose }: ComparePageProps) {
  const compared = useAsked<GitComparison>("compare", { ref: branch }, `${status.refs} ${status.commit}`)
  const [busy, run] = useRun()
  const name = nameOf(branch)
  const known = compared instanceof Error ? undefined : compared
  return (
    <Opened
      name={<span className="truncate font-medium">{name}</span>}
      title={name}
      label={name}
      back="Back to the history"
      side={`compare:${known?.base}..${known?.tip}`}
      detail={compared}
      deeds={branchDeeds(branch, { status, run, onName }, true)}
      busy={busy}
      onAdd={onAdd}
      onClose={onClose}
    >
      {known && (
        <p className="px-3 pt-1 pb-2 text-sm text-muted-foreground">
          {countOf(known.ahead)} ahead of {status.branch}
          {known.behind > 0 && `, ${known.behind} behind`}
        </p>
      )}
    </Opened>
  )
}
