import { Selectable, Spinner, toast } from "@veynode/ui"

import { Bar } from "./Bar"
import { ChangedFile } from "./ChangedFile"
import { ChatFile } from "./ChatFile"
import { CommitBar } from "./CommitBar"
import { readSelection } from "./selection"
import { addToContext, type ChatFile as File, type Given, useView } from "./store"

/** With more than this the files start closed: then the list is what one looks for first. */
const OPEN_FILES = 8
const OPEN_LINES = 400
const NO_EDITS: File[] = []

const add = (files: Given[]) => void addToContext(files).catch((error: Error) => toast.error(error.message))

/** What has changed in the folder: against the last commit, on the whole branch, or as the conversation tells it. */
export function Git() {
  const { status, error, scope: chosen, left, edits: told, takesFiles } = useView()
  const outside = status === null
  // A choice that is gone, such as the whole branch once it is the main one, is not kept to.
  const gone = chosen === "wholeBranch" ? !status?.wholeBranch : chosen === "chat" && told === undefined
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
  if (outside && told === undefined) return <Empty title="This folder is not in a Git repository" />

  const changes = scope === "chat" ? undefined : (status?.[scope] ?? undefined)
  const commits = scope === "uncommitted" && changes !== undefined && changes.total > 0
  const { total, added, deleted } = changes ?? said
  const small = total <= OPEN_FILES && added + deleted <= OPEN_LINES
  const nothing =
    scope === "chat"
      ? "The agent has changed no files in this chat"
      : scope === "uncommitted"
        ? "Everything is committed"
        : "This branch has no changes"
  return (
    <>
      <Bar status={status} scope={scope} lines={changes ?? said} withChat={told !== undefined} />
      {scope === "chat" && told === null ? (
        <Spinner className="m-auto translate-y-[calc(var(--inset-bottom)/-2)]" />
      ) : edits.length === 0 && !changes?.total ? (
        <Empty title={nothing} />
      ) : (
        <main className="flex min-h-0 flex-1 flex-col">
          <Selectable
            className="flex flex-col gap-2 overscroll-contain px-3 pb-[calc(12px+var(--inset-bottom))] *:flex-none"
            // Where the files end: the bar for the commit is over them, 12px from the foot.
            inset={commits ? "calc(var(--commit-bar) + 12px + var(--inset-bottom))" : "var(--inset-bottom)"}
            read={readSelection}
            onAdd={takesFiles ? add : undefined}
          >
            {edits.map((file) => (
              <ChatFile key={file.path} file={file} defaultOpen={small} />
            ))}
            {scope !== "chat" &&
              changes?.files.map((file) => (
                <ChangedFile
                  key={`${scope}-${file.path}`}
                  scope={scope}
                  file={file}
                  defaultOpen={small}
                  chosen={commits ? !left.has(file.path) : undefined}
                />
              ))}
            {changes && changes.total > changes.files.length && (
              <p className="py-2 text-center text-sm text-muted-foreground">
                And {changes.total - changes.files.length} more files
              </p>
            )}
            {commits && <CommitBar changes={changes} />}
          </Selectable>
        </main>
      )}
    </>
  )
}

const Empty = ({ title }: { title: string }) => (
  <p className="m-auto px-4 pb-(--inset-bottom) text-center text-sm text-muted-foreground">{title}</p>
)
