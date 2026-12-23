import { Button, Picker, Spinner, toast } from "@veynode/ui"
import { ArrowUpIcon, ChevronDownIcon, GitBranchIcon } from "lucide-react"
import { useState } from "react"

import type { GitStatus } from "../git"
import { BranchDialog } from "./BranchDialog"
import { act, change, type Scope } from "./store"

const names: Record<Scope, string> = {
  uncommitted: "Uncommitted",
  chat: "From this chat",
  wholeBranch: "Whole branch",
}

type BarProps = {
  /** Null: there is no Git here, only what the chat tells. */
  status: GitStatus | null
  scope: Scope
  lines: { added: number; deleted: number }
  /** The host tells what the conversation changed. */
  withChat: boolean
}

/** Left: what is listed below. Right: the branch it is on, and what that still has to push. */
export function Bar({ status, scope, lines, withChat }: BarProps) {
  const counts = (
    <span className="flex gap-1.5 font-medium tabular-nums">
      {lines.added > 0 && <span className="text-(--done)">+{lines.added}</span>}
      {lines.deleted > 0 && <span className="text-(--failed)">−{lines.deleted}</span>}
    </span>
  )
  if (!status)
    return (
      <div className="flex h-11 flex-none items-center gap-1.5 px-6 py-2 text-sm font-medium">
        {names.chat}
        {counts}
      </div>
    )
  const scopes: Scope[] = [
    "uncommitted",
    ...(withChat ? (["chat"] as const) : []),
    ...(status.wholeBranch ? (["wholeBranch"] as const) : []),
  ]
  return (
    <div className="flex flex-none items-center gap-2 px-3 py-2 text-sm">
      <Picker
        title="Changes"
        button={<Button variant="ghost" size="sm" className="gap-1.5" />}
        choices={scopes.map((each) => ({ id: each, name: names[each] }))}
        value={scope}
        onChoose={(id) => change({ scope: id as Scope })}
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
  const [naming, setNaming] = useState(false)
  /** What Git is at. One thing at a time: each changes what the next would start from. */
  const [busy, setBusy] = useState<"push" | "other">()
  const { branch, branches, hasRemote, ahead, behind } = status
  const run = (what: typeof busy, request: Promise<void>) => {
    setBusy(what)
    void request.catch((error: Error) => toast.error(error.message)).finally(() => setBusy(undefined))
  }
  const commits = `${ahead} ${ahead === 1 ? "commit" : "commits"}`
  return (
    <div className="ml-auto flex min-w-0 items-center rounded-sm bg-secondary max-md:rounded-lg">
      <BranchDialog open={naming} onOpenChange={setNaming} />
      <Picker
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
        choices={branches.map((each) => ({ id: each, name: each }))}
        value={branch ?? undefined}
        onChoose={(id) => run("other", act("switch", { branch: id, create: false }))}
        more={[
          { name: "New branch", onClick: () => setNaming(true) },
          ...(hasRemote && branch
            ? [
                {
                  name: "Pull",
                  end: behind > 0 && <span className="text-muted-foreground tabular-nums">{behind}</span>,
                  onClick: () => run("other", act("pull")),
                },
              ]
            : []),
        ]}
        align="end"
        className="max-h-[min(26rem,var(--available-height))] w-64"
      >
        {busy === "other" ? <Spinner /> : <GitBranchIcon className="text-muted-foreground" />}
        <span className="truncate">{branch ?? "No branch"}</span>
        <ChevronDownIcon className="text-muted-foreground" />
      </Picker>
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
            onClick={() => run("push", act("push"))}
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
