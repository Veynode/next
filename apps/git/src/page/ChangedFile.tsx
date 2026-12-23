import {
  Checkbox,
  Collapsible,
  CollapsibleContent,
  DiffView,
  fileDiff,
  FileDiffHeader,
  Spinner,
  useHighlightedSides,
} from "@veynode/ui"
import { type ReactNode, useCallback, useMemo } from "react"

import type { GitFile, GitOmitted, GitScope, GitText } from "../git"
import { FileMenu } from "./FileActions"
import { showing } from "./selection"
import { ask, change, placeOf, read as view } from "./store"
import { useText } from "./use-text"

/** Drawing more changed lines than this takes too long. */
export const MOST_LINES = 3000

const reasons: Record<GitOmitted, string> = { binary: "Not text", large: "Too large" }

type ChangedFileProps = {
  scope: GitScope
  file: GitFile
  defaultOpen: boolean
  /** Whether it goes into the commit. Undefined where nothing is committed. */
  chosen: boolean | undefined
}

/** A file Git says has changed. Its text is only asked for while it is open. */
export function ChangedFile({ scope, file, defaultOpen, chosen }: ChangedFileProps) {
  const { path, kind, lines, version } = file
  const omitted = file.omitted ?? (lines && lines.added + lines.deleted > MOST_LINES ? "large" : undefined)
  const read = useCallback(() => ask<GitText>("text", { scope, path }), [scope, path])
  const { text, open, busy, toggle } = useText(read, version, defaultOpen, omitted !== undefined)
  const beside = chosen !== undefined
  const choose = (into: boolean) => {
    const left = new Set(view().left)
    if (into) left.delete(path)
    else left.add(path)
    change({ left })
  }
  return (
    <Collapsible
      data-slot="file-diff"
      aria-busy={!omitted && busy}
      // There is nothing to see in it: its line says why.
      disabled={omitted !== undefined}
      open={open && !omitted}
      onOpenChange={toggle}
    >
      <FileMenu file={file} scope={scope} row={<div data-slot="file-diff-row" title={omitted && path} />}>
        {beside && (
          <Checkbox checked={chosen} onCheckedChange={choose} aria-label={`Commit ${path}`} className="ml-3" />
        )}
        <FileDiffHeader
          path={path}
          kind={kind === "new" || kind === "deleted" ? kind : undefined}
          additions={lines?.added ?? 0}
          deletions={lines?.deleted ?? 0}
        />
        {omitted && (
          <span className="flex-none pr-3 text-sm text-muted-foreground">
            {kind === "conflict" ? "In conflict" : reasons[omitted]}
          </span>
        )}
      </FileMenu>
      <CollapsibleContent data-slot="file-diff-content">
        {kind === "conflict" && <Note beside={beside}>In conflict. Resolve it before you commit.</Note>}
        <FileText path={path} place={placeOf(path, scope)} text={text} beside={beside} />
      </CollapsibleContent>
    </Collapsible>
  )
}

/** In line with the file's name above it, which stands further in `beside` a checkbox. */
export function Note({ beside = false, children }: { beside?: boolean; children: ReactNode }) {
  return (
    <p className={`pt-0.5 pr-3 pb-3 text-sm text-muted-foreground ${beside ? "pl-[66px]" : "pl-[38px]"}`}>{children}</p>
  )
}

/** It is open from the start, and its text is not here yet. */
export const Reading = () => (
  <div className="grid h-16 place-items-center">
    <Spinner />
  </div>
)

type FileTextProps = { path: string; place: string; text: GitText | Error | undefined; beside: boolean }

function FileText({ path, place, text, beside }: FileTextProps) {
  if (!text) return <Reading />
  if (text instanceof Error) return <Note beside={beside}>{text.message}</Note>
  // It became so a moment ago.
  if ("omitted" in text) return <Note beside={beside}>{reasons[text.omitted]}</Note>
  return <TextDiff path={path} place={place} {...text} />
}

type TextDiffProps = { path: string; place: string; oldText: string | null; newText: string | null }

function TextDiff({ path, place, oldText, newText }: TextDiffProps) {
  const sides = useHighlightedSides(path, oldText, newText)
  const model = useMemo(() => fileDiff(oldText, newText), [oldText, newText])
  return <DiffView ref={showing({ path: place, lines: model.lines, numbered: true })} model={model} sides={sides} />
}
