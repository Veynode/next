import {
  Button,
  Collapsible,
  CollapsibleContent,
  DiffView,
  FileDiffHeader,
  fileDiff,
  useHighlightedSides,
} from "@veynode/ui"
import { useCallback, useEffect, useMemo, useState } from "react"

import { MOST_LINES, Note, Reading } from "./ChangedFile"
import { FileMenu } from "./FileActions"
import { showing } from "./selection"
import { type ChatEdit, type ChatFile as File, counted, placeOf, readEdits } from "./store"
import { useText } from "./use-text"

/** A file the agent said it changed in the conversation, each edit of it on its own: only the parts are known. */
export function ChatFile({ file, defaultOpen }: { file: File; defaultOpen: boolean }) {
  const { path, isNew, added, deleted, version } = file
  const read = useCallback(() => readEdits(path), [path])
  const { text, current, open, busy, toggle } = useText(read, version, defaultOpen)
  const edits = useMemo(
    () =>
      text === undefined || text instanceof Error
        ? undefined
        : text.map((edit) => ({ ...edit, model: fileDiff(edit.oldText, edit.newText) })),
    [text],
  )
  /** Goes on until this many lines are drawn: more of them at once take too long. */
  const [most, setMost] = useState(MOST_LINES)
  let lines = 0
  const drawn = edits?.filter(({ model }) => {
    if (lines >= most) return false
    lines += model.additions + model.deletions
    return true
  })
  const rest = edits && drawn ? edits.length - drawn.length : 0
  useEffect(() => {
    if (!current || !edits) return
    const sum = (of: "additions" | "deletions") => edits.reduce((all, { model }) => all + model[of], 0)
    counted(path, version, { added: sum("additions"), deleted: sum("deletions") })
  }, [current, edits, path, version])
  return (
    <Collapsible data-slot="file-diff" aria-busy={busy} open={open} onOpenChange={toggle}>
      <FileMenu file={{ path, kind: isNew ? "new" : "changed" }} scope="chat" row={<div data-slot="file-diff-row" />}>
        <FileDiffHeader path={path} kind={isNew ? "new" : undefined} additions={added} deletions={deleted} />
      </FileMenu>
      <CollapsibleContent data-slot="file-diff-content">
        {text === undefined && <Reading />}
        {text instanceof Error && <Note>{text.message}</Note>}
        {edits?.length === 0 && <Note>The agent has undone what it changed here</Note>}
        {drawn?.map((edit, i) => (
          <EditDiff key={i} path={path} {...edit} />
        ))}
        {rest > 0 && (
          <Button variant="ghost" size="sm" className="mx-1.5 mb-1.5" onClick={() => setMost(lines + MOST_LINES)}>
            Show {rest} more {rest === 1 ? "edit" : "edits"}
          </Button>
        )}
      </CollapsibleContent>
    </Collapsible>
  )
}

function EditDiff({ path, oldText, newText, model }: ChatEdit & { path: string; model: ReturnType<typeof fileDiff> }) {
  return (
    <DiffView
      // Only the part is known, not where in the file it is.
      ref={showing({ path: placeOf(path, "chat"), lines: model.lines, numbered: false })}
      model={model}
      sides={useHighlightedSides(path, oldText, newText)}
    />
  )
}
