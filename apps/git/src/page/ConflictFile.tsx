import {
  Button,
  Collapsible,
  CollapsibleContent,
  type DiffPick,
  DiffView,
  fileDiff,
  FileDiffHeader,
  Spinner,
  useHighlightedSides,
} from "@veynode/ui"
import { useCallback, useMemo, useState } from "react"

import type { GitConflict, GitFile, GitTake } from "../git"
import { type Block, blocksOf, type Side, sidesOf } from "./blocks"
import { Note, Reading } from "./ChangedFile"
import { FileMenu } from "./FileActions"
import { act, ask } from "./store"
import { useRun } from "./use-run"
import { useText } from "./use-text"

/** What the two sides are called. */
type Names = readonly [ours: string, theirs: string]
type ConflictFileProps = {
  file: GitFile
  /** What they are for the person. Undefined where only the marks in the file say it. */
  sides: Names | undefined
  defaultOpen: boolean
}

/** A file that Git could not merge: the person says at each place which side it is. */
export function ConflictFile({ file, sides, defaultOpen }: ConflictFileProps) {
  const { path, version } = file
  const read = useCallback(() => ask<GitConflict>("conflict", { path }), [path])
  const { text, open, busy, toggle } = useText(read, version, defaultOpen)
  const [sending, run] = useRun()
  const resolve = (take: GitTake) =>
    run(act("resolve", { path, version: (text as GitConflict | undefined)?.version ?? version, take }))
  return (
    <Collapsible data-slot="file-diff" aria-busy={busy} open={open} onOpenChange={toggle}>
      <FileMenu file={file} scope="uncommitted" row={<div data-slot="file-diff-row" />}>
        <FileDiffHeader path={path} kind="conflict" additions={0} deletions={0} />
      </FileMenu>
      <CollapsibleContent data-slot="file-diff-content">
        {!text ? (
          <Reading />
        ) : text instanceof Error ? (
          <Note>{text.message}</Note>
        ) : "there" in text ? (
          <WholeFile {...text.there} names={sides ?? ["ours", "theirs"]} sending={sending} onTake={resolve} />
        ) : (
          <Places
            path={path}
            ours={text.ours}
            theirs={text.theirs}
            isMarked={text.names !== null}
            names={sides ?? text.names ?? ["", ""]}
            sending={sending}
            onTake={resolve}
          />
        )}
      </CollapsibleContent>
    </Collapsible>
  )
}

type TakeProps = { names: Names; sending: boolean; onTake: (take: GitTake) => void }

/** There are no places to choose in: it is one side or the other. */
function WholeFile({ ours, theirs, names, ...rest }: TakeProps & { ours: boolean; theirs: boolean }) {
  const [our, their] = names
  if (ours && theirs)
    return (
      <Either {...rest} note="Both have changed it, and it can only be taken as a whole.">
        {[
          ["ours", `Use ${our}`],
          ["theirs", `Use ${their}`],
        ]}
      </Either>
    )
  const [gone, changed] = ours ? [their, our] : [our, their]
  return (
    <Either
      {...rest}
      note={ours || theirs ? `Deleted in ${gone}, changed in ${changed}.` : "Both have deleted or moved it."}
    >
      {[
        ...(ours || theirs ? [[ours ? "ours" : "theirs", "Keep the file"] as const] : []),
        [ours ? "theirs" : "ours", "Delete the file"],
      ]}
    </Either>
  )
}

type EitherProps = Omit<TakeProps, "names"> & { note: string; children: (readonly [take: GitTake, name: string])[] }

/** What there is to say of a file, and a button for each way to end its conflict. */
function Either({ note, sending, onTake, children }: EitherProps) {
  return (
    <>
      <Note>{note}</Note>
      <div className="flex gap-2 px-3 pb-3 pl-[38px]">
        {children.map(([take, name]) => (
          <Button key={name} variant="secondary" size="sm" disabled={sending} onClick={() => onTake(take)}>
            <span className="truncate">{name}</span>
          </Button>
        ))}
      </div>
    </>
  )
}

type PlacesProps = TakeProps & { path: string; ours: string; theirs: string; isMarked: boolean }

/** The file with both versions of each place where they differ, and which of them it is to be. */
function Places({ path, ours, theirs, isMarked, names, sending, onTake }: PlacesProps) {
  const model = useMemo(() => fileDiff(ours, theirs), [ours, theirs])
  const blocks = useMemo(() => blocksOf(model.lines), [model])
  const colors = useHighlightedSides(path, ours, theirs)
  const [chosen, setChosen] = useState<ReadonlyMap<string, Side>>(() => new Map())
  const choose = (of: Block[], side: Side) =>
    setChosen((before) => new Map([...before, ...of.map(({ key }) => [key, side] as const)]))
  const left = blocks.filter(({ key }) => !chosen.has(key)).length

  if (blocks.length === 0 && isMarked)
    return (
      <Either note="They differ only in the ends of lines, or in letters of an old encoding." {...{ sending, onTake }}>
        {[
          ["ourPlaces", `Use ${names[0]}`],
          ["theirPlaces", `Use ${names[1]}`],
        ]}
      </Either>
    )
  if (blocks.length === 0)
    return (
      <div className="flex items-center gap-3 pr-3 pb-2">
        <div className="flex-1 pt-2">
          <Note>It has no conflict marks any more.</Note>
        </div>
        <Button size="sm" disabled={sending} onClick={() => onTake([])}>
          {sending && <Spinner />}
          Resolve
        </Button>
      </div>
    )
  const picks = blocks.map(({ key, from, to, lines }): DiffPick => {
    const side = chosen.get(key)
    const off = lines.flatMap(({ old: [first, last] }, i) => {
      const isOurs = first < last
      return side === (isOurs ? "theirs" : "ours") ? [from + i] : []
    })
    return { from, to, on: true, off }
  })
  return (
    <>
      <DiffView
        model={model}
        sides={colors}
        versus={names}
        picks={picks}
        over={(at) => (
          <Sides names={names} side={chosen.get(blocks[at]!.key)} onSide={(to) => choose([blocks[at]!], to)} />
        )}
      />
      <div className="flex flex-wrap items-center gap-2 px-3 pb-2.5 text-sm">
        <span className="text-muted-foreground tabular-nums">
          {left === 0 ? "All chosen" : `${left} of ${blocks.length} to choose`}
        </span>
        <div className="ml-auto flex min-w-0 gap-1.5">
          {blocks.length > 1 &&
            (["ours", "theirs"] as const).map((side, i) => (
              <Button
                key={side}
                variant="ghost"
                size="sm"
                className="min-w-0 shrink"
                onClick={() => choose(blocks, side)}
              >
                <span className="truncate">All {names[i]}</span>
              </Button>
            ))}
          <Button size="sm" disabled={sending || left > 0} onClick={() => onTake(takeOf(blocks, chosen))}>
            {sending && <Spinner />}
            Resolve
          </Button>
        </div>
      </div>
    </>
  )
}

type SidesProps = { names: Names; side: Side | undefined; onSide: (side: Side) => void }

/** One side everywhere is that also where nobody sees that they differ, as in the ends of lines. */
function takeOf(blocks: Block[], chosen: ReadonlyMap<string, Side>): GitTake {
  const [side, ...others] = new Set(blocks.map(({ key }) => chosen.get(key)))
  if (others.length === 0 && side !== "both") return side === "ours" ? "ourPlaces" : "theirPlaces"
  return sidesOf(blocks, chosen)
}

/** Which version one place of the file is to have. */
function Sides({ names: [ours, theirs], side, onSide }: SidesProps) {
  const each = { ours, theirs, both: "Both" }
  return (
    <div role="group" aria-label="Which version" data-slot="conflict-sides">
      {(["ours", "theirs", "both"] as const).map((one) => (
        <button key={one} type="button" aria-pressed={side === one} data-side={one} onClick={() => onSide(one)}>
          {each[one]}
        </button>
      ))}
    </div>
  )
}
