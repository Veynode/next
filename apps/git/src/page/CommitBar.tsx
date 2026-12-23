import { Button, Checkbox, Input, Spinner, toast } from "@veynode/ui"
import { useState } from "react"

import type { GitChanges } from "../git"
import { change, commit, useView } from "./store"

/** Floats over the files, which run on under it: how many of them, the message, and the button. */
export function CommitBar({ changes }: { changes: GitChanges }) {
  const { message, left } = useView()
  const [busy, setBusy] = useState(false)
  const { files, total } = changes
  const chosen = files.filter(({ path }) => !left.has(path)).map(({ path }) => path)
  const all = chosen.length === files.length
  const conflict = files.some(({ kind }) => kind === "conflict")
  // Of a list that was cut, all of it means the rest too.
  const count = all ? total : chosen.length
  const send = () => {
    setBusy(true)
    commit(all && total > files.length ? null : chosen)
      .catch((error: Error) => toast.error(error.message))
      .finally(() => setBusy(false))
  }
  return (
    // What is under it shows below it too, down to the edge of the screen. Without an inset that would be a strip of
    // half a line: then it is covered.
    <div className="sticky bottom-0 z-10 mt-auto before:absolute before:inset-x-0 before:-bottom-3 before:h-[clamp(0px,(12px-var(--inset-bottom))*99,34px)] before:bg-background">
      <form
        className="relative flex h-(--commit-bar) flex-col justify-between rounded-2xl bg-(--raised) p-3 shadow-md"
        onSubmit={(e) => {
          e.preventDefault()
          if (!busy && !conflict && message.trim() && count > 0) send()
        }}
      >
        <label className="flex items-center gap-2 self-start pl-3 text-sm max-md:min-h-8">
          <Checkbox
            checked={all}
            onCheckedChange={(into) => change({ left: new Set(into ? [] : files.map(({ path }) => path)) })}
          />
          <span className="tabular-nums">
            {conflict ? "Resolve the conflicts to commit" : `${count} of ${total} ${total === 1 ? "file" : "files"}`}
          </span>
        </label>
        <div className="flex gap-2">
          <Input
            className="flex-1"
            placeholder="Commit message"
            aria-label="Commit message"
            enterKeyHint="done"
            value={message}
            onChange={(e) => change({ message: e.target.value })}
          />
          <Button
            type="submit"
            size="lg"
            className="bg-clip-border"
            disabled={busy || conflict || !message.trim() || count === 0}
          >
            {busy && <Spinner />}
            Commit
          </Button>
        </div>
      </form>
    </div>
  )
}
