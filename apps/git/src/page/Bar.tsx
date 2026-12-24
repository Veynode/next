import { Button, Picker, Spinner, toast } from "@veynode/ui"
import { ArrowUpIcon, ChevronDownIcon, GitBranchIcon } from "lucide-react"
import { useState } from "react"

import { BOTH_NEW, type GitStatus } from "../git"
import { BranchPicker } from "./BranchPicker"
import { newBranch, push, renameBranch, switchTo } from "./deeds"
import { ForceDialog } from "./ForceDialog"
import { useNaming } from "./NameDialog"
import { PullDialog } from "./PullDialog"
import { act, change, type Tab } from "./store"

const names: Record<Tab, string> = {
  uncommitted: "Uncommitted",
  chat: "From this chat",
  wholeBranch: "Whole branch",
  history: "History",
  stashes: "Stashes",
}

type Lines = { added: number; deleted: number }

export const Counts = ({ added, deleted }: Lines) => (
  <span className="flex gap-1.5 font-medium tabular-nums">
    {added > 0 && <span className="text-(--done)">+{added}</span>}
    {deleted > 0 && <span className="text-(--failed)">−{deleted}</span>}
  </span>
)

type BarProps = {
  /** Null: there is no Git here, only what the chat tells. */
  status: GitStatus | null
  scope: Tab
  /** Of what is listed below. The history and the stashes have none. */
  lines?: Lines
  /** The host tells what the conversation changed. */
  withChat: boolean
}

/** Left: what is listed below. Right: the branch it is on, and what that still has to push. */
export function Bar({ status, scope, lines, withChat }: BarProps) {
  const counts = lines && <Counts {...lines} />
  if (!status)
    return (
      <div className="flex h-11 flex-none items-center gap-1.5 px-6 py-2 text-sm font-medium">
        {names.chat}
        {counts}
      </div>
    )
  const scopes: Tab[] = [
    "uncommitted",
    ...(withChat ? (["chat"] as const) : []),
    ...(status.wholeBranch ? (["wholeBranch"] as const) : []),
    "history",
    ...(status.stashes.length > 0 ? (["stashes"] as const) : []),
  ]
  return (
    <div className="flex flex-none items-center gap-2 px-3 py-2 text-sm">
      <Picker
        title="Git"
        button={<Button variant="ghost" size="sm" className="gap-1.5" />}
        choices={scopes.map((each) => ({ id: each, name: names[each] }))}
        value={scope}
        onChoose={(id) => change({ scope: id as Tab })}
        className="w-56"
      >
        {names[scope]}
        {counts}
        <ChevronDownIcon className="text-muted-foreground" />
      </Picker>
      <BranchControl status={status} />
    </div>
  )
}

function BranchControl({ status }: { status: GitStatus }) {
  const [naming, askName] = useNaming()
  const [forcing, setForcing] = useState(false)
  const [pulling, setPulling] = useState(false)
  /** What Git is at. One thing at a time: each changes what the next would start from. */
  const [busy, setBusy] = useState<"push" | "other">()
  const { branch, hasRemote, upstream, ahead, behind, wasHere } = status
  // A plain push would be refused. One to a branch of another name is Git's to refuse.
  const refused = ahead > 0 && behind > 0 && upstream?.endsWith(`/${branch}`) === true
  // What somebody else has pushed is never replaced.
  const replaces = refused && wasHere !== false
  const run = (what: typeof busy, request: Promise<unknown>) => {
    setBusy(what)
    void request.catch((error: Error) => toast.error(error.message)).finally(() => setBusy(undefined))
  }
  const pull = () =>
    act("pull").catch((error: Error) => {
      if (!error.message.endsWith(BOTH_NEW)) throw error
      setPulling(true)
    })
  const commits = `${ahead} ${ahead === 1 ? "commit" : "commits"}`
  return (
    <div className="ml-auto flex min-w-0 items-center rounded-sm bg-secondary max-md:rounded-lg">
      {naming}
      <ForceDialog
        status={status}
        open={forcing && replaces}
        onOpenChange={setForcing}
        onForce={() => run("push", act("force_push", { on: branch }))}
        onPull={() => run("other", pull())}
      />
      <PullDialog
        status={status}
        open={pulling && ahead > 0 && behind > 0}
        onOpenChange={setPulling}
        run={(request) => run("other", request)}
      />
      <BranchPicker
        title="Branch"
        button={
          <Button
            variant="ghost"
            size="sm"
            className="min-w-0 shrink px-2.5 hover:bg-foreground/5"
            disabled={busy !== undefined}
            aria-label={branch ? `Branch ${branch}` : "No branch"}
          />
        }
        status={status}
        value={branch === null ? undefined : `refs/heads/${branch}`}
        onChoose={(ref) => run("other", switchTo(ref))}
        more={[
          { name: "New branch", onClick: () => askName(newBranch()) },
          ...(branch ? [{ name: "Rename", onClick: () => askName(renameBranch(branch)) }] : []),
          ...(hasRemote ? [{ name: "Fetch", onClick: () => run("other", act("fetch")) }] : []),
          ...(hasRemote && branch
            ? [
                {
                  name: "Pull",
                  end: behind > 0 && <span className="text-muted-foreground tabular-nums">{behind}</span>,
                  onClick: () => run("other", pull()),
                },
              ]
            : []),
        ]}
        align="end"
      >
        {busy === "other" ? <Spinner /> : <GitBranchIcon className="text-muted-foreground" />}
        <span className="truncate">{branch ?? "No branch"}</span>
        <ChevronDownIcon className="text-muted-foreground" />
      </BranchPicker>
      {ahead > 0 && (
        <>
          <span aria-hidden className="h-4 w-px flex-none bg-foreground/15" />
          <Button
            variant="ghost"
            size="sm"
            className="px-2.5 tabular-nums hover:bg-foreground/5"
            title={`Push ${commits}`}
            aria-label={`Push ${commits}`}
            disabled={busy !== undefined}
            onClick={() => (replaces ? setForcing(true) : refused ? setPulling(true) : run("push", push(branch)))}
          >
            {busy === "push" ? <Spinner /> : <ArrowUpIcon className="text-muted-foreground" />}
            {/* A phone keeps the room for the branch's name. */}
            <span className="max-md:hidden">Push</span> {ahead}
          </Button>
        </>
      )}
    </div>
  )
}
