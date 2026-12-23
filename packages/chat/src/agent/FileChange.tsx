import { FileDiff } from "@veynode/ui"

import { useKept } from "../parts/kept"
import type { FileEdit } from "./steps"
import type { ToolItem } from "./timeline"
import { useWhole } from "./whole"

const FOLDED: ReadonlySet<number> = new Set()

type FileChangeProps = {
  /** What tells it from the others in its row. */
  name: string
  /** As it is shown. */
  path: string
  /** The calls that changed it. */
  calls: ToolItem[]
  /** What they changed in it. */
  editOf: (calls: ToolItem[]) => FileEdit | undefined
  /** Whether it is open at first. */
  open: boolean
}

/** A file that an agent changed, which stays as the person left it. A long diff is read when it is opened. */
export function FileChange({ name, path, calls, editOf, open: first }: FileChangeProps) {
  const [wanted, setWanted] = useKept(name, first)
  const [unfolded, setUnfolded] = useKept(`${name} unfolded`, FOLDED)
  const whole = useWhole(name, calls, wanted)
  const edit = editOf(whole.calls)
  if (!edit) return null
  const { leftOut, oldText, newText } = edit
  return (
    <FileDiff
      path={path}
      oldText={oldText}
      newText={newText}
      summary={
        leftOut && {
          kind: leftOut.before === 0 ? "new" : undefined,
          additions: leftOut.added,
          deletions: leftOut.removed,
        }
      }
      note={leftOut && whole.error}
      busy={whole.open !== wanted}
      open={whole.open}
      onOpenChange={() => setWanted(!wanted)}
      unfolded={unfolded}
      onUnfoldedChange={setUnfolded}
    />
  )
}
