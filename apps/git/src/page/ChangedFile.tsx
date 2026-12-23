import {
  Checkbox,
  Collapsible,
  CollapsibleContent,
  type DiffPick,
  DiffView,
  fileDiff,
  FileDiffHeader,
  type FileDiffModel,
  Spinner,
  useHighlightedSides,
} from "@veynode/ui"
import { type ReactNode, useCallback, useMemo } from "react"

import type { GitFile, GitOmitted, GitSide, GitText } from "../git"
import { blocksOf, choose, chooseFile, outOf } from "./blocks"
import { FileMenu } from "./FileActions"
import { showing } from "./selection"
import { ask, change, placeOf, read as view } from "./store"
import { useText } from "./use-text"

/** Drawing more changed lines than this takes too long. */
export const MOST_LINES = 3000

export const reasons: Record<GitOmitted, string> = { binary: "Not text", large: "Too large" }

type ChangedFileProps = {
  scope: GitSide
  file: GitFile
  defaultOpen: boolean
  /** Whether it goes into the commit. Undefined where nothing is committed. */
  chosen?: boolean | undefined
  /** The changes in it that stay out. */
  leftBlocks?: readonly string[] | undefined
}

/** A file Git says has changed. Its text is only asked for while it is open. */
export function ChangedFile({ scope, file, defaultOpen, chosen, leftBlocks }: ChangedFileProps) {
  const { path, kind, lines, version } = file
  const omitted = file.omitted ?? (lines && lines.added + lines.deleted > MOST_LINES ? "large" : undefined)
  const read = useCallback(() => ask<GitText>("text", { scope, path }), [scope, path])
  const { text, open, busy, toggle } = useText(read, version, defaultOpen, omitted !== undefined)
  const [oldText, newText] = text && "oldText" in text ? [text.oldText, text.newText] : [undefined, undefined]
  const model = useMemo(() => fileDiff(oldText, newText), [oldText, newText])
  const beside = chosen !== undefined
  const blocks = beside && kind === "changed" ? blocksOf(model.lines) : []
  const picks = blocks.map((block): DiffPick => {
    const { from, to, lines: own } = block
    const off = outOf(block, leftBlocks ?? []).map((i) => from + i)
    const on = chosen === true && off.length < own.length
    return { from, to, on, off: on ? off : [] }
  })
  // Until its text is here nobody knows whether some of it is still left out.
  const all = picks.length > 0 ? picks.every(({ on, off }) => on && off.length === 0) : chosen === true && !leftBlocks
  const some = picks.length > 0 ? picks.some(({ on }) => on) : chosen === true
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
          <Checkbox
            checked={all}
            indeterminate={some && !all}
            onCheckedChange={(into) => change(chooseFile(view(), path, into))}
            aria-label={`Commit ${path}`}
            className="ml-3"
          />
        )}
        <FileDiffHeader
          path={path}
          kind={kind === "new" || kind === "deleted" ? kind : undefined}
          additions={lines?.added ?? 0}
          deletions={lines?.deleted ?? 0}
        />
        {omitted && <span className="flex-none pr-3 text-sm text-muted-foreground">{reasons[omitted]}</span>}
      </FileMenu>
      <CollapsibleContent data-slot="file-diff-content">
        <FileText
          path={path}
          place={placeOf(path, scope)}
          // The lines of a commit may be elsewhere in the file by now.
          numbered={scope === "uncommitted" || scope === "wholeBranch"}
          text={text}
          model={model}
          // One change of one line is the file.
          picks={blocks.length > 1 || (lines && Math.max(lines.added, lines.deleted) > 1) ? picks : undefined}
          onPick={(at, into, place) => {
            const line = place === undefined ? undefined : place - blocks[at]!.from
            change(choose(view(), path, blocks, { at, line, into }))
          }}
          beside={beside}
        />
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

type OfFile = {
  path: string
  place: string
  numbered: boolean
  model: FileDiffModel
  picks: DiffPick[] | undefined
  onPick: (at: number, on: boolean, line?: number) => void
}
type FileTextProps = OfFile & { text: GitText | Error | undefined; beside: boolean }

function FileText({ text, beside, ...file }: FileTextProps) {
  if (!text) return <Reading />
  if (text instanceof Error) return <Note beside={beside}>{text.message}</Note>
  // It became so a moment ago.
  if ("omitted" in text) return <Note beside={beside}>{reasons[text.omitted]}</Note>
  // Each line reads as before.
  if (
    file.model.kind === "unchanged" &&
    text.oldText !== null &&
    text.newText !== null &&
    text.oldText !== text.newText
  )
    return <Note beside={beside}>Only the ends of its lines have changed</Note>
  return <TextDiff {...file} {...text} />
}

type TextDiffProps = OfFile & { oldText: string | null; newText: string | null }

function TextDiff({ path, place, numbered, oldText, newText, model, picks, onPick }: TextDiffProps) {
  const sides = useHighlightedSides(path, oldText, newText)
  return (
    <DiffView
      ref={showing({ path: place, lines: model.lines, numbered })}
      model={model}
      sides={sides}
      picks={picks}
      onPick={onPick}
    />
  )
}
