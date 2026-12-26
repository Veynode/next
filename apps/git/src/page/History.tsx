import { Button, fileSticker, Input, Spinner, Sticker, Toggle, useIsMobile, whenOf } from "@veynode/ui"
import { VirtualList } from "@veynode/virtual-list"
import { ChevronDownIcon, UserPenIcon, XIcon } from "lucide-react"
import { useEffect, useEffectEvent, useMemo, useRef, useState } from "react"

import type { GitCommit, GitStatus } from "../git"
import { Blame } from "./Blame"
import { BranchPicker } from "./BranchPicker"
import { CommitPage } from "./CommitPage"
import { ComparePage } from "./ComparePage"
import { branchDeeds, commitDeeds, type Means, nameOf } from "./deeds"
import { ancestorsOf, graphOf, type GraphRow } from "./graph"
import { Graph, graphWidth } from "./GraphCell"
import { MoreMenu } from "./MoreMenu"
import { useNaming } from "./NameDialog"
import { Refs } from "./Refs"
import { useReset } from "./ResetDialog"
import { Row, Rows, useRowHeight } from "./Rows"
import { change, type Given, type LogOf, useView } from "./store"
import { useHistory } from "./use-history"
import { useRun } from "./use-run"

/** Until the person has stopped typing. */
const TYPING_MS = 200
const ALL = { id: "all", name: "All branches" }
const HERE = { id: "HEAD", name: "This branch" }

type HistoryProps = { status: GitStatus; onAdd: ((files: Given[]) => void) | undefined }

/** The commits of all branches or of one, with the graph beside them. One that is pressed opens over them. */
export function History({ status, onAdd }: HistoryProps) {
  const { log: chosen, opened: pressed } = useView()
  const [typed, setTyped] = useState("")
  const [query, setQuery] = useState("")
  useEffect(() => {
    const timer = setTimeout(() => setQuery(typed.trim()), typed ? TYPING_MS : 0)
    return () => clearTimeout(timer)
  }, [typed])
  const { branch, commit, refs } = status
  const [naming, onName] = useNaming()
  const [resetting, onReset] = useReset(branch)

  const of = isGone(chosen.ref, status) ? { ...chosen, ref: null } : chosen
  const opened = pressed && isGone(pressed, status) ? undefined : pressed
  const found = of.path === undefined && query ? query : undefined
  const { log, version, busy, error, more } = useHistory({ ...of, query: found }, `${refs} ${commit} ${branch}`)
  const commits = log?.commits
  // Of some of the commits only, a graph would show lines that are not there.
  const whole = found === undefined && of.path === undefined && !busy
  const graph = useMemo(() => (whole && commits ? graphOf(commits) : undefined), [whole, commits])
  const own = useMemo(() => (whole && commits ? ancestorsOf(commit, commits) : undefined), [whole, commits, commit])
  const isOwn = (hash: string) =>
    (of.ref !== null && isHere(of.ref, status)) ||
    own?.has(hash) === true ||
    commits?.some((commit) => commit.hash === hash && commit.isOwn) === true
  const means = { status, onName, onReset, isOwn }
  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      {naming}
      {resetting}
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
            <OfFile path={of.path} of={of} />
          )}
          <BranchActions means={means} status={status} of={of} />
        </div>
        {of.path !== undefined && of.blame ? (
          <Blame
            key={JSON.stringify(of)}
            path={of.path}
            of={isHere(of.ref, status) ? undefined : of.ref!}
            status={status}
            onAdd={onAdd}
          />
        ) : !commits ? (
          <p className="m-auto px-4 pb-(--inset-bottom) text-center text-sm text-muted-foreground">
            {error ?? <Spinner />}
          </p>
        ) : commits.length === 0 ? (
          <p className="m-auto px-4 pb-(--inset-bottom) text-center text-sm text-muted-foreground">
            {found !== undefined
              ? "No commit has this in its message, author or hash"
              : of.path !== undefined
                ? "No commit here has changed this file"
                : "There are no commits yet"}
          </p>
        ) : (
          <Commits
            commits={commits}
            graph={graph}
            status={status}
            // Another list starts at its top, also that of what was searched, once it is here.
            key={log.of}
            onEnd={log.more ? more : undefined}
            version={version}
            means={means}
          />
        )}
      </div>
      {opened?.startsWith("refs/") && (
        <ComparePage
          key={opened}
          branch={opened}
          status={status}
          onAdd={onAdd}
          means={means}
          onClose={() => change({ opened: undefined })}
        />
      )}
      {opened !== undefined && !opened.startsWith("refs/") && (
        <CommitPage
          key={opened}
          hash={opened}
          known={commits?.find(({ hash }) => hash === opened)}
          status={status}
          path={of.path}
          onAdd={onAdd}
          means={means}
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

/** It is of what is checked out. The history of all branches has no lines of its own: they are those here. */
const isHere = (ref: string | null, { branch }: GitStatus) =>
  ref === null || ref === HERE.id || ref === `refs/heads/${branch}`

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

/** The file whose history it is, until that is put away: its commits, or its lines with theirs. */
function OfFile({ path, of }: { path: string; of: LogOf }) {
  return (
    <div className="flex min-w-0 flex-1 items-center gap-1.5 pl-1">
      <Sticker kind={fileSticker(path)} size={20} />
      <span className="truncate font-medium" title={path}>
        {path.slice(path.lastIndexOf("/") + 1)}
      </span>
      <Button variant="ghost" size="icon-sm" aria-label="Show all files" onClick={() => change({ log: { ref: null } })}>
        <XIcon />
      </Button>
      <Toggle
        size="sm"
        className="ml-auto"
        aria-label="Blame"
        title="Blame"
        pressed={of.blame === true}
        onPressedChange={(blame) => change({ log: { ...of, blame } })}
      >
        <UserPenIcon />
      </Toggle>
    </div>
  )
}

/** What can be done with the branch one looks at, while it is not the one that is checked out. */
function BranchActions({ status, of, means }: { status: GitStatus; of: LogOf; means: Omit<Means, "run"> }) {
  const [busy, run] = useRun()
  const { ref } = of
  if (ref === null || isHere(ref, status)) return null
  return <MoreMenu title={nameOf(ref)} busy={busy} deeds={branchDeeds(ref, { ...means, run })} />
}

type CommitsProps = {
  commits: GitCommit[]
  graph: GraphRow[] | undefined
  status: GitStatus
  /** The person is close to the last one, and there are more. */
  onEnd: (() => void) | undefined
  /** The commits were read again: what was asked for at their end is not coming any more. */
  version: string | undefined
  means: Omit<Means, "run">
}

function Commits({ commits, graph, status, onEnd, version, means }: CommitsProps) {
  const phone = useIsMobile()
  const height = useRowHeight()
  const [, run] = useRun()
  const width = graph && graphWidth(graph)
  return (
    <Rows items={commits} deedsOf={(commit) => commitDeeds(commit, { ...means, run })}>
      <VirtualList
        items={commits.map((commit, i) => ({
          id: commit.hash,
          commit,
          line: graph?.[i],
          width,
          rowHeight: height,
          branch: status.branch,
          most: phone ? 1 : 2,
        }))}
        height={height}
      >
        {({ commit, line, width, rowHeight, branch, most }) => (
          <Row
            hash={commit.hash}
            mark={
              line &&
              width !== undefined && (
                <Graph row={line} width={width} height={rowHeight} merge={commit.parents.length > 1} />
              )
            }
            title={
              <>
                <span className="min-w-0 truncate max-md:text-base">{commit.subject}</span>
                <Refs commit={commit} branch={branch} most={most} />
              </>
            }
            detail={`${commit.author} · ${whenOf(commit.at)}`}
            onClick={() => change({ opened: commit.hash })}
          />
        )}
      </VirtualList>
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
