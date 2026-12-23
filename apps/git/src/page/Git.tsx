import { Selectable, Spinner, toast } from "@veynode/ui"

import { NO_GIT, NO_REPOSITORY } from "../git"
import { Bar } from "./Bar"
import { ChangedFile } from "./ChangedFile"
import { ChatFile } from "./ChatFile"
import { CommitBar } from "./CommitBar"
import { ConflictFile } from "./ConflictFile"
import { History } from "./History"
import { areSmall } from "./open-files"
import { readSelection } from "./selection"
import { Stashes } from "./Stashes"
import { addToContext, type ChatFile as File, type Given, useView } from "./store"
import { UnderWay } from "./UnderWay"

const NO_EDITS: File[] = []
/** So many files in conflict are open from the start. */
const FEW = 5

const add = (files: Given[]) => void addToContext(files).catch((error: Error) => toast.error(error.message))

/** What has changed in the folder: against the last commit, on the whole branch, as the conversation tells it, or ever. */
export function Git() {
  const { status, hasGit, error, scope: chosen, left, leftBlocks, amend, edits: told, takesFiles } = useView()
  const outside = status === null
  // A choice that is gone, such as the whole branch once it is the main one, is not kept to.
  const gone =
    (chosen === "wholeBranch" && !status?.wholeBranch) ||
    (chosen === "chat" && told === undefined) ||
    (chosen === "stashes" && !status?.stashes.length)
  const scope = outside && told !== undefined ? "chat" : gone ? "uncommitted" : chosen
  const edits = scope === "chat" && told ? told : NO_EDITS
  const said = {
    total: edits.length,
    added: edits.reduce((sum, { added }) => sum + added, 0),
    deleted: edits.reduce((sum, { deleted }) => sum + deleted, 0),
  }

  if (status === undefined)
    return error === undefined ? (
      <div className="grid flex-1 place-items-center pb-(--inset-bottom)">
        <Spinner />
      </div>
    ) : (
      <Empty title={error} />
    )
  if (outside && told === undefined) return <Empty title={hasGit ? NO_REPOSITORY : NO_GIT} />

  const onAdd = takesFiles ? add : undefined
  if ((scope === "history" || scope === "stashes") && status) {
    const List = scope === "history" ? History : Stashes
    return (
      <>
        <Bar status={status} scope={scope} withChat={told !== undefined} />
        <List status={status} onAdd={onAdd} />
      </>
    )
  }
  const compared = scope === "uncommitted" || scope === "wholeBranch" ? scope : undefined
  const changes = (compared && status?.[compared]) ?? undefined
  const underWay = scope === "uncommitted" ? status?.underWay : undefined
  // Without a change the last commit can still get another message. What waits here makes its own commit.
  const commits =
    scope === "uncommitted" && status && !underWay && (status.uncommitted.total > 0 || amend !== undefined)
  const small = areSmall(changes ?? said)
  const nothing =
    scope === "chat"
      ? "The agent has changed no files in this chat"
      : scope === "uncommitted"
        ? "Nothing to commit"
        : "This branch has no changes"
  return (
    <>
      <Bar status={status} scope={scope} lines={changes ?? said} withChat={told !== undefined} />
      {scope === "chat" && told === null ? (
        <Spinner className="m-auto translate-y-[calc(var(--inset-bottom)/-2)]" />
      ) : edits.length === 0 && !changes?.total && !commits && !underWay ? (
        <Empty title={nothing} />
      ) : (
        <main className="flex min-h-0 flex-1 flex-col">
          <Selectable
            className="flex flex-col gap-2 overscroll-contain px-3 pb-[calc(12px+var(--inset-bottom))] *:flex-none"
            // Where the files end: the bar for the commit is over them, 12px from the foot.
            inset={commits ? "calc(var(--commit-bar) + 12px + var(--inset-bottom))" : "var(--inset-bottom)"}
            read={readSelection}
            onAdd={onAdd}
          >
            {underWay && <UnderWay {...underWay} conflicts={status!.conflicts} />}
            {edits.map((file) => (
              <ChatFile key={file.path} file={file} defaultOpen={small} />
            ))}
            {/* Where it is without the bar. */}
            {commits && changes?.total === 0 && (
              <div className="absolute inset-0 flex">
                <Empty title={nothing} />
              </div>
            )}
            {compared &&
              changes?.files.map((file) =>
                file.kind === "conflict" ? (
                  <ConflictFile
                    key={`conflict-${file.path}`}
                    file={file}
                    sides={underWay ? [underWay.ours, underWay.theirs] : undefined}
                    defaultOpen={(status?.conflicts ?? 0) <= FEW}
                  />
                ) : (
                  <ChangedFile
                    key={`${compared}-${file.path}`}
                    scope={compared}
                    file={file}
                    defaultOpen={small}
                    chosen={commits ? !left.has(file.path) : undefined}
                    leftBlocks={commits ? leftBlocks.get(file.path) : undefined}
                  />
                ),
              )}
            {changes && changes.total > changes.files.length && (
              <p className="py-2 text-center text-sm text-muted-foreground">
                And {changes.total - changes.files.length} more files
              </p>
            )}
            {commits && <CommitBar status={status} />}
          </Selectable>
        </main>
      )}
    </>
  )
}

const Empty = ({ title }: { title: string }) => (
  <p className="m-auto px-4 pb-(--inset-bottom) text-center text-sm text-muted-foreground">{title}</p>
)
