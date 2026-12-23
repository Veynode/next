import type { ChatEdit } from "../model"
import { Change } from "./Change"
import { Counts } from "./Counts"

/**
 * The files an agent changed: one line saying how many and how much ("2 files changed +12 −3"),
 * then each file's diff. A single file opens at once; several open on demand,
 * unless `defaultOpen` says otherwise.
 */
export function EditSteps({
  edits,
  defaultOpen = edits.length === 1,
}: {
  edits: ChatEdit[]
  defaultOpen?: boolean | undefined
}) {
  return (
    <div data-slot="edit-steps" className="flex w-full max-w-2xl flex-col gap-1.5">
      <p className="flex items-center gap-2 px-3 text-sm text-muted-foreground">
        {edits.length === 1 ? "1 file" : `${edits.length} files`} changed
        <Counts edits={edits} />
      </p>
      {edits.map((edit) => (
        <Change
          key={edit.path}
          name={`file ${edit.path}`}
          path={edit.path}
          oldText={edit.oldText}
          newText={edit.newText}
          open={defaultOpen}
        />
      ))}
    </div>
  )
}
