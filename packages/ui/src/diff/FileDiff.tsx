import { useMemo } from "react"
import { ChevronDownIcon } from "lucide-react"

import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "../primitives/collapsible"
import { Sticker } from "../sticker/Sticker"
import { fileSticker } from "../sticker/files"
import { DiffView, type DiffViewProps } from "./DiffView"
import { useHighlightedSides } from "./highlight"
import { fileDiff } from "./line-diff"

export type FileDiffProps = {
  path: string
  oldText?: string | null | undefined
  newText?: string | null | undefined
  /** Without it, it is open at first and keeps that by itself. */
  open?: boolean | undefined
  onOpenChange?: ((open: boolean) => void) | undefined
  /** What its line says while the texts are not here. */
  summary?: Pick<FileDiffHeaderProps, "kind" | "additions" | "deletions"> | undefined
  /** It was pressed, and opens once the texts are here. */
  busy?: boolean | undefined
  /** Shown in the place of the diff, such as why it is not here. */
  note?: string | undefined
  /** Its line leads to a dialog (see `CollapsibleTrigger`). */
  dialog?: boolean | undefined
  tabIndex?: FileDiffHeaderProps["tabIndex"]
} & Pick<DiffViewProps, "unfolded" | "onUnfoldedChange" | "wraps" | "whole" | "onWholeChange">

export type FileDiffHeaderProps = {
  path: string
  /** Says New, Deleted or Conflict. */
  kind?: "new" | "deleted" | "conflict" | undefined
  additions: number
  deletions: number
  /** -1: the Tab key goes past it. */
  tabIndex?: number | undefined
  dialog?: boolean | undefined
}

/** The line of a file that opens to its diff: its flat sticker, its folder (muted) and name, the lines added and removed. */
export function FileDiffHeader({ path, kind, additions, deletions, tabIndex, dialog }: FileDiffHeaderProps) {
  const cut = path.lastIndexOf("/")
  const folder = cut >= 0 ? path.slice(0, cut + 1) : ""
  const name = path.slice(cut + 1)
  return (
    <CollapsibleTrigger data-slot="file-diff-header" tabIndex={tabIndex} dialog={dialog}>
      <Sticker kind={fileSticker(path)} size={18} />
      <span data-slot="file-diff-path" title={path}>
        {folder && <span data-slot="file-diff-folder">{folder}</span>}
        <span data-slot="file-diff-name">{name}</span>
      </span>
      {kind === "new" && <span data-slot="file-diff-kind">New</span>}
      {kind === "deleted" && (
        <span data-slot="file-diff-kind" data-deleted="">
          Deleted
        </span>
      )}
      {kind === "conflict" && (
        <span data-slot="file-diff-kind" data-conflict="">
          Conflict
        </span>
      )}
      <span data-slot="file-diff-counts">
        {additions > 0 && <span data-add="">+{additions}</span>}
        {deletions > 0 && <span data-del="">−{deletions}</span>}
      </span>
      <ChevronDownIcon data-chevron className="size-4 shrink-0 text-muted-foreground" />
    </CollapsibleTrigger>
  )
}

/** One file's edit, as a row that opens to the diff. */
export function FileDiff(props: FileDiffProps) {
  const { path, oldText, newText, open, onOpenChange, summary, busy, note, dialog, tabIndex = -1, ...view } = props
  const model = useMemo(() => fileDiff(oldText, newText), [oldText, newText])
  const sides = useHighlightedSides(path, oldText, newText)
  const line = summary ?? {
    kind: model.kind === "new" || model.kind === "deleted" ? model.kind : undefined,
    additions: model.additions,
    deletions: model.deletions,
  }
  return (
    <Collapsible data-slot="file-diff" aria-busy={busy} defaultOpen open={open} onOpenChange={onOpenChange}>
      <FileDiffHeader path={path} {...line} tabIndex={tabIndex} dialog={dialog} />
      <CollapsibleContent data-slot="file-diff-content">
        {note === undefined ? (
          <DiffView model={model} sides={sides} {...view} />
        ) : (
          <p className="pt-0.5 pr-3 pb-3 pl-[38px] text-sm text-muted-foreground">{note}</p>
        )}
      </CollapsibleContent>
    </Collapsible>
  )
}
