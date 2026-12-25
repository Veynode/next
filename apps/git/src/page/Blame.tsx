import {
  DiffView,
  type FileDiffModel,
  Selectable,
  Spinner,
  useHighlightedSides,
  dateAndTimeOf,
  shortWhenOf,
} from "@veynode/ui"
import { type CSSProperties, useMemo } from "react"

import type { GitBlame, GitStatus } from "../git"
import { reasons } from "./ChangedFile"
import { readSelection, showing } from "./selection"
import { change, type Given, placeOf } from "./store"
import { useAsked } from "./use-asked"

type BlameProps = {
  path: string
  /** A branch in full. Undefined: the one that is checked out, with what is not committed. */
  of: string | undefined
  status: GitStatus
  onAdd: ((files: Given[]) => void) | undefined
}

/** A file, and beside its lines who wrote them. */
export function Blame({ path, of, status, onAdd }: BlameProps) {
  const { files } = status.uncommitted
  const version = of ? status.refs : `${status.commit} ${files.find((file) => file.path === path)?.version}`
  const blame = useAsked<GitBlame>("blame", { path, ref: of }, version)
  const why = blame instanceof Error ? blame.message : blame && "omitted" in blame ? reasons[blame.omitted] : undefined
  if (!blame || why !== undefined)
    return (
      <p className="m-auto px-4 pb-(--inset-bottom) text-center text-sm text-muted-foreground">{why ?? <Spinner />}</p>
    )
  return (
    <Selectable
      className="overscroll-contain px-3 pb-[calc(12px+var(--inset-bottom))]"
      inset="var(--inset-bottom)"
      read={readSelection}
      onAdd={onAdd}
    >
      <Lines path={path} blame={blame as Known} isNow={of === undefined} />
    </Selectable>
  )
}

type Known = Extract<GitBlame, { lines: string[] }>
type Commit = Known["commits"][number]

/** Of many lines from one commit, whose they are is said again after so many: the first may be out of sight. */
const AGAIN = 20

function Lines({ path, blame: { lines, commits, runs }, isNow }: { path: string; blame: Known; isNow: boolean }) {
  const model = useMemo((): FileDiffModel => {
    const all = lines.map((text, i) => ({ kind: "context" as const, newNo: i + 1, text }))
    const hunks = [{ lines: all, hiddenBefore: 0, start: 0 }]
    return { lines: all, hunks, hiddenAfter: 0, additions: 0, deletions: 0, kind: "unchanged" }
  }, [lines])
  const sides = useHighlightedSides(
    path,
    undefined,
    useMemo(() => lines.join("\n"), [lines]),
  )
  const note = useMemo(() => {
    const newest = commits.map((_, i) => i).toSorted((a, b) => commits[b]!.at - commits[a]!.at)
    const wrote = runs.flatMap(({ commit, count }) =>
      Array.from({ length: count }, (_, i) => ({ commit, isSaid: i % AGAIN === 0 })),
    )
    return (place: number) => {
      const { commit, isSaid } = wrote[place]!
      if (commit === null) return <span data-slot="blame" title="Not committed" />
      return <Who commit={commits[commit]!} isSaid={isSaid} age={newest.indexOf(commit) / commits.length} />
    }
  }, [commits, runs])
  return (
    <div data-slot="blame-file" data-alone={new Set(commits.map(({ author }) => author)).size < 2 || undefined}>
      <DiffView
        ref={showing({ path: placeOf(path, "uncommitted"), lines: model.lines, numbered: isNow })}
        model={model}
        sides={sides}
        note={note}
      />
    </div>
  )
}

/** `age`: from 0, the newest in the file, up to 1. */
function Who({ commit, isSaid, age }: { commit: Commit; isSaid: boolean; age: number }) {
  const { hash, author, at, subject } = commit
  return (
    <button
      type="button"
      data-slot="blame"
      style={{ "--age": age } as CSSProperties}
      title={`${subject}\n${author}, ${dateAndTimeOf(at)}`}
      tabIndex={isSaid ? 0 : -1}
      aria-label={`${subject}, ${author}`}
      onClick={() => change({ opened: hash })}
    >
      {isSaid && (
        <>
          <span>{shortWhenOf(at)}</span>
          <span data-slot="blame-author">{author}</span>
        </>
      )}
    </button>
  )
}
