import { Button, fileSticker, Input, Spinner, Sticker, useIsMobile } from "@veynode/ui"
import { ChevronDownIcon, XIcon } from "lucide-react"
import { useEffect, useEffectEvent, useMemo, useRef, useState } from "react"

import type { GitCommit, GitStatus } from "../git"
import { BranchDialog, type From } from "./BranchDialog"
import { BranchPicker } from "./BranchPicker"
import { CommitPage } from "./CommitPage"
import { branchDeeds, commitDeeds, nameOf } from "./deeds"
import { graphOf, type GraphRow } from "./graph"
import { Graph, graphWidth } from "./GraphCell"
import { MoreMenu } from "./MoreMenu"
import { Refs } from "./Refs"
import { Row, Rows, useRowHeight } from "./Rows"
import { change, type Given, type LogOf, useView } from "./store"
import { useHistory } from "./use-history"
import { useRun } from "./use-run"
import { whenOf } from "./when"

/** Until the person has stopped typing. */
const TYPING_MS = 200
const ALL = { id: "all", name: "All branches" }
const HERE = { id: "HEAD", name: "This branch" }

type HistoryProps = { status: GitStatus; onAdd: ((files: Given[]) => void) | undefined }

/** The commits of all branches or of one, with the graph beside them. One that is pressed opens over them. */
export function History({ status, onAdd }: HistoryProps) {
  const { log: chosen, opened } = useView()
  const [typed, setTyped] = useState("")
  const [query, setQuery] = useState("")
  useEffect(() => {
    const timer = setTimeout(() => setQuery(typed.trim()), typed ? TYPING_MS : 0)
    return () => clearTimeout(timer)
  }, [typed])
  const [from, setFrom] = useState<From>()
  const [naming, setNaming] = useState(false)
  const name = (what: From) => {
    setFrom(what)
    setNaming(true)
  }

  const { branch, commit, refs } = status
  const of = isGone(chosen.ref, status) ? { ...chosen, ref: null } : chosen
  const found = of.path === undefined && query ? query : undefined
  const { log, version, busy, error, more } = useHistory({ ...of, query: found }, `${refs} ${commit} ${branch}`)
  const commits = log?.commits
  // Of some of the commits only, a graph would show lines that are not there.
  const whole = found === undefined && of.path === undefined && !busy
  const graph = useMemo(() => (whole && commits ? graphOf(commits) : undefined), [whole, commits])
  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      <BranchDialog from={from} open={naming} onOpenChange={setNaming} />
      {/* What lies under an open commit is not there for the keyboard. */}
      <div className="flex min-h-0 flex-1 flex-col" inert={opened !== undefined}>
        <div className="flex flex-none items-center gap-2 px-3 pb-2 text-sm">
          <OfBranch status={status} of={of} />
          {of.path === undefined ? (
            <Input
              type="search"
              className="flex-1"
              placeholder="Search commits"
              aria-label="Search commits"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              enterKeyHint="search"
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
            />
          ) : (
            <OfFile path={of.path} />
          )}
          <BranchActions status={status} of={of} onBranch={name} />
        </div>
        {!commits ? (
          <p className="m-auto px-4 pb-(--inset-bottom) text-center text-sm text-muted-foreground">
            {error ?? <Spinner />}
          </p>
        ) : commits.length === 0 ? (
          <p className="m-auto px-4 pb-(--inset-bottom) text-center text-sm text-muted-foreground">
            {found === undefined ? "There are no commits yet" : "No commit has this in its message, author or hash"}
          </p>
        ) : (
          <Commits
            commits={commits}
            graph={graph}
            branch={branch}
            last={commit}
            // Another list starts at its top.
            key={JSON.stringify(of)}
            onEnd={log.more ? more : undefined}
            version={version}
            onBranch={name}
          />
        )}
      </div>
      {opened !== undefined && (
        <CommitPage
          key={opened}
          hash={opened}
          known={commits?.find(({ hash }) => hash === opened)}
          branch={branch}
          isLast={opened === commit}
          path={of.path}
          onAdd={onAdd}
          onBranch={name}
          onClose={() => change({ opened: undefined })}
        />
      )}
    </div>
  )
}

/** Its branch was deleted. Of a list that was cut nobody knows. */
const isGone = (ref: string | null, { branches, remoteBranches, otherBranches }: GitStatus) => {
  const [, kind, name = ""] = /^refs\/(heads|remotes)\/(.+)$/.exec(ref ?? "") ?? []
  return kind !== undefined && otherBranches === 0 && !(kind === "heads" ? branches : remoteBranches).includes(name)
}

/** Which branch the history is of. */
function OfBranch({ status, of }: { status: GitStatus; of: LogOf }) {
  const { ref } = of
  return (
    <BranchPicker
      title="History of"
      button={<Button variant="secondary" size="lg" className="max-w-[45%] min-w-0 shrink" />}
      status={status}
      first={[ALL, HERE]}
      value={ref ?? ALL.id}
      onChoose={(id) => change({ log: { ...of, ref: id === ALL.id ? null : id } })}
    >
      <span className="truncate">{ref === null ? ALL.name : ref === HERE.id ? HERE.name : nameOf(ref)}</span>
      <ChevronDownIcon className="text-muted-foreground" />
    </BranchPicker>
  )
}

/** The file whose history it is, until that is put away. */
function OfFile({ path }: { path: string }) {
  return (
    <div className="flex min-w-0 flex-1 items-center gap-1.5 pl-1">
      <Sticker kind={fileSticker(path)} size={20} />
      <span className="truncate font-medium" title={path}>
        {path.slice(path.lastIndexOf("/") + 1)}
      </span>
      <Button variant="ghost" size="icon-sm" aria-label="Show all files" onClick={() => change({ log: { ref: null } })}>
        <XIcon />
      </Button>
    </div>
  )
}

/** What can be done with the branch one looks at, while it is not the one that is checked out. */
function BranchActions({ status, of, onBranch }: { status: GitStatus; of: LogOf; onBranch: (from: From) => void }) {
  const [busy, run] = useRun()
  const { branch } = status
  const { ref } = of
  if (ref === null || ref === HERE.id || ref === `refs/heads/${branch}`) return null
  return <MoreMenu title={nameOf(ref)} busy={busy} deeds={branchDeeds(ref, { branch, run, onBranch })} />
}

type CommitsProps = {
  commits: GitCommit[]
  graph: GraphRow[] | undefined
  branch: string | null
  /** The last commit. */
  last: string | null
  /** The person is close to the last one, and there are more. */
  onEnd: (() => void) | undefined
  /** The commits were read again: what was asked for at their end is not coming any more. */
  version: string | undefined
  onBranch: (from: From) => void
}

function Commits({ commits, graph, branch, last, onEnd, version, onBranch }: CommitsProps) {
  const phone = useIsMobile()
  const height = useRowHeight()
  const [, run] = useRun()
  const width = graph && graphWidth(graph)
  return (
    <Rows
      items={commits}
      deedsOf={(commit) => commitDeeds(commit, { branch, run, onBranch, isLast: commit.hash === last })}
    >
      {commits.map((commit, i) => (
        <Row
          key={commit.hash}
          hash={commit.hash}
          mark={
            graph?.[i] &&
            width !== undefined && (
              <Graph row={graph[i]} width={width} height={height} merge={commit.parents.length > 1} />
            )
          }
          title={
            <>
              <span className="min-w-0 truncate max-md:text-base">{commit.subject}</span>
              <Refs commit={commit} branch={branch} most={phone ? 1 : 2} />
            </>
          }
          detail={`${commit.author} · ${whenOf(commit.at)}`}
          onClick={() => change({ opened: commit.hash })}
        />
      ))}
      {/* A new one after each time: it may still be in view. */}
      {onEnd && <End key={`${commits.length} ${version}`} onSeen={onEnd} />}
    </Rows>
  )
}

function End({ onSeen }: { onSeen: () => void }) {
  const mark = useRef<HTMLDivElement>(null)
  const seen = useEffectEvent(onSeen)
  useEffect(() => {
    const watch = new IntersectionObserver(([entry]) => entry?.isIntersecting && seen(), {
      root: mark.current!.parentElement,
      rootMargin: "800px",
    })
    watch.observe(mark.current!)
    return () => watch.disconnect()
  }, [])
  return (
    <div ref={mark} className="grid h-12 place-items-center">
      <Spinner />
    </div>
  )
}
