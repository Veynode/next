import type { LeftOut } from "@veynode/protocol"
import { fileDiff } from "@veynode/ui"
import { useMemo } from "react"

/** Null: the file is new, or was deleted. */
type Counted = { oldText: string | null; newText: string | null; leftOut?: LeftOut | undefined }

/** The lines that were added and removed, in all the files together. */
export function Counts({ edits }: { edits: Counted[] }) {
  const { additions, deletions } = useMemo(() => {
    const all = edits.map(({ oldText, newText, leftOut }) =>
      leftOut ? { additions: leftOut.added, deletions: leftOut.removed } : fileDiff(oldText, newText),
    )
    return {
      additions: all.reduce((sum, one) => sum + one.additions, 0),
      deletions: all.reduce((sum, one) => sum + one.deletions, 0),
    }
  }, [edits])
  if (additions + deletions === 0) return null
  return (
    <span data-slot="file-diff-counts">
      {additions > 0 && <span data-add="">+{additions}</span>}
      {deletions > 0 && <span data-del="">−{deletions}</span>}
    </span>
  )
}
