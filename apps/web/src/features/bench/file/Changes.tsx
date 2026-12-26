import { useMode } from "@veynode/navigation/react"
import { Button, DiffView, useHighlightedSides } from "@veynode/ui"

import { asWritten } from "../../../data/file-drafts"
import type { Editing } from "./use-editing"

const VERSUS = ["In the file", "Yours"] as const

/** What the person has written beside what is in the file, and what is to be done with it. */
export function Changes({ path, editing }: { path: string; editing: Editing }) {
  const phone = useMode() === "stack"
  const { draft, file, since, isSaving, saveOver, discard, both, setCompares } = editing
  const mine = draft?.text ?? ""
  const theirs = file?.kind === "text" ? asWritten(file.text) : (draft?.was ?? "")
  const sides = useHighlightedSides(path, theirs, mine)
  const isConflict = since === "changed"
  return (
    <div data-slot="file-changes" className="flex min-h-0 flex-1 flex-col">
      <div className="flex-none px-4 py-3">
        <p className="font-medium">{isConflict ? "Someone else changed this file too" : "Not saved yet"}</p>
        {isConflict && (
          <p className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground">
            <Which className="bg-(--info)">{VERSUS[0]}</Which>
            <Which className="bg-(--waiting)">{VERSUS[1]}</Which>
          </p>
        )}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 pb-3">
        <DiffView
          oldText={theirs}
          newText={mine}
          sides={sides}
          versus={isConflict ? VERSUS : undefined}
          wraps={phone}
        />
      </div>
      <div className="flex flex-none flex-wrap gap-2 border-t px-4 pt-3 pb-[calc(var(--stack-inset-bottom,0px)+12px)]">
        {isConflict ? (
          <>
            {both && <Button onClick={both}>Keep both</Button>}
            <Button variant={both ? "outline" : "default"} busy={isSaving} onClick={saveOver}>
              Keep mine
            </Button>
            <Button variant="outline" disabled={isSaving} onClick={discard}>
              Keep the file’s
            </Button>
          </>
        ) : (
          <>
            <Button busy={isSaving} onClick={saveOver}>
              Save
            </Button>
            <Button variant="outline" disabled={isSaving} onClick={discard}>
              Discard
            </Button>
          </>
        )}
        <Button variant="ghost" className="ml-auto" onClick={() => setCompares(false)}>
          Back
        </Button>
      </div>
    </div>
  )
}

const Which = ({ className, children }: { className: string; children: string }) => (
  <span className="flex items-center gap-1.5">
    <span aria-hidden className={`size-2 rounded-full ${className}`} />
    {children}
  </span>
)
