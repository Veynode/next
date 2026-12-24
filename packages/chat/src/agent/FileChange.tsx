import { DiffView, FileDiff, Spinner, useHighlightedSides } from "@veynode/ui"

import { useLineTab } from "../parts/in-dialog"
import { useKept } from "../parts/kept"
import type { FileEdit } from "./steps"
import type { ToolItem } from "./timeline"
import { useWhole } from "./whole"

const FOLDED: ReadonlySet<number> = new Set()

type Changed = {
  /** What tells it from the others in its row. */
  name: string
  /** As it is shown. */
  path: string
  /** The calls that changed it. */
  calls: ToolItem[]
  /** What they changed in it. */
  editOf: (calls: ToolItem[]) => FileEdit | undefined
}

type FileChangeProps = Changed & {
  /** It is to be agreed to: it is open at first, and all of its lines are there. */
  asks?: boolean | undefined
  /** It opens in a dialog and not here, where this leads. */
  onDialog?: (() => void) | undefined
}

/**
 * A file that an agent changed, which stays as the person left it. A long diff is read when it is opened, and shows its
 * first lines at first: the talk goes on under it.
 */
export function FileChange({ name, path, calls, editOf, asks = false, onDialog }: FileChangeProps) {
  const [chosen, setWanted] = useKept(name, asks)
  const wanted = chosen && !onDialog
  const [unfolded, setUnfolded] = useKept(`${name} unfolded`, FOLDED)
  const [all, setAll] = useKept(`${name} all`, false)
  const whole = useWhole(name, calls, wanted)
  const tabIndex = useLineTab()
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
      onOpenChange={onDialog ?? (() => setWanted(!wanted))}
      dialog={onDialog !== undefined}
      tabIndex={tabIndex}
      unfolded={unfolded}
      onUnfoldedChange={setUnfolded}
      wraps
      whole={asks ? undefined : all}
      onWholeChange={setAll}
    />
  )
}

/** All of its lines, by themselves: for a dialog that is about nothing else, and has its name. */
export function LoneChange({ name, path, calls, editOf }: Changed) {
  const [unfolded, setUnfolded] = useKept(`${name} unfolded`, FOLDED)
  const whole = useWhole(name, calls, true)
  const { leftOut, oldText, newText } = editOf(whole.calls) ?? {}
  const sides = useHighlightedSides(path, oldText, newText)
  if (whole.error !== undefined) return <p className="text-sm text-muted-foreground">{whole.error}</p>
  if (leftOut) return <Spinner className="mx-auto my-6" />
  return (
    <DiffView
      oldText={oldText}
      newText={newText}
      sides={sides}
      unfolded={unfolded}
      onUnfoldedChange={setUnfolded}
      wraps
    />
  )
}
