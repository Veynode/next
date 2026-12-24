import {
  Action,
  Actions,
  ContextMenu,
  ContextMenuTrigger,
  Dialog,
  DialogContent,
  DialogSubject,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  fileSticker,
  Sticker,
  toast,
  useIsMobile,
} from "@veynode/ui"
import { CopyIcon, HistoryIcon, MessageSquarePlusIcon, Trash2Icon, Undo2Icon, UserPenIcon, XIcon } from "lucide-react"
import { type ReactElement, type ReactNode, useRef, useState } from "react"

import type { GitFile } from "../git"
import { act, addToContext, change, placeOf, read, type Scope, useView } from "./store"

type File = Pick<GitFile, "path" | "kind"> & { version?: string }
type FileProps = { file: File; scope: Scope }

const ADD = "Add to Context"
const COPY = "Copy path"
const HISTORY = "Show history"
const BLAME = "Blame"
const DISCARD = "Discard changes"
/** What cannot be taken back says what it does. */
const forGood = ({ kind }: File) => (kind === "new" ? "Delete this file" : "Back to the last commit")

const copyPath = ({ path }: File) =>
  // A page that did not come over HTTPS has no clipboard.
  void (async () => navigator.clipboard.writeText(path))().catch(() => toast.error("Could not copy"))
/** On the branch where the person sees the file: that of the history a commit is in, or the one that is compared. */
const showHistory = ({ path }: File, scope: Scope, blame = false) => {
  const { log, opened } = read()
  const ref = scope.startsWith("commit:") ? log.ref : scope.startsWith("compare:") ? opened : undefined
  change({ scope: "history", log: { ref: ref === undefined ? "HEAD" : ref, path, blame }, opened: undefined })
}
const discard = ({ path, version }: File) =>
  void act("discard", { path, version }).catch((error: Error) => toast.error(error.message))

/** What the scope and the chat allow. */
function useAllowed({ file: { path, kind }, scope }: FileProps) {
  const { takesFiles } = useView()
  const now = scope === "uncommitted" || scope === "wholeBranch"
  // What the conversation tells of may be in no repository.
  const hasHistory = scope !== "chat" && !(kind === "new" && (scope === "uncommitted" || scope.startsWith("stash:")))
  return {
    // One that is deleted is not there to be read, and one of a commit may be gone since.
    canAdd: takesFiles && kind !== "deleted" && (now || scope === "chat"),
    // A conflict ends with one of its sides, which are called by their names there.
    canDiscard: scope === "uncommitted" && kind !== "conflict",
    hasHistory,
    hasBlame: hasHistory && kind !== "deleted",
    add: () => void addToContext([{ path: placeOf(path, scope) }]).catch((error: Error) => toast.error(error.message)),
  }
}

/** What can be done with a changed file, as the items of a menu. */
function FileMenuItems({ file, scope }: FileProps) {
  const { canAdd, canDiscard, hasHistory, hasBlame, add } = useAllowed({ file, scope })
  return (
    <>
      {canAdd && <DropdownMenuItem onClick={add}>{ADD}</DropdownMenuItem>}
      {hasHistory && <DropdownMenuItem onClick={() => showHistory(file, scope)}>{HISTORY}</DropdownMenuItem>}
      {hasBlame && <DropdownMenuItem onClick={() => showHistory(file, scope, true)}>{BLAME}</DropdownMenuItem>}
      <DropdownMenuItem onClick={() => copyPath(file)}>{COPY}</DropdownMenuItem>
      {canDiscard && (
        <DropdownMenuSub>
          <DropdownMenuSubTrigger>{DISCARD}</DropdownMenuSubTrigger>
          <DropdownMenuSubContent>
            <DropdownMenuItem variant="destructive" onClick={() => discard(file)}>
              {forGood(file)}
            </DropdownMenuItem>
          </DropdownMenuSubContent>
        </DropdownMenuSub>
      )}
    </>
  )
}

type FileMenuProps = FileProps & { row: ReactElement; children: ReactNode }

/** A file's row. What can be done with it comes with a right click or a long press: in a menu, on a phone in a dialog. */
export function FileMenu({ file: now, scope, row, children }: FileMenuProps) {
  const phone = useIsMobile()
  // As it was when the menu was opened: an agent may write on, and only what the person saw is to go.
  const [file, setFile] = useState(now)
  const [open, setOpen] = useState(false)
  const held = useRef(false)
  return (
    <>
      <ContextMenu
        onOpenChange={(opens, details) => {
          if (!opens) return
          setFile(now)
          held.current = true
          if (!phone) return
          details.cancel()
          setOpen(true)
        }}
      >
        <ContextMenuTrigger
          render={row}
          className="select-none"
          onTouchStart={() => {
            held.current = false
          }}
          // The finger that opened it does not tap as well.
          onTouchEnd={(event) => held.current && event.preventDefault()}
        >
          {children}
        </ContextMenuTrigger>
        <DropdownMenuContent className="w-56">
          <FileMenuItems file={file} scope={scope} />
        </DropdownMenuContent>
      </ContextMenu>
      <Dialog open={open} onOpenChange={(to) => setOpen(to)}>
        <DialogContent>
          <FileChoices file={file} scope={scope} close={() => setOpen(false)} />
        </DialogContent>
      </Dialog>
    </>
  )
}

/** The same for a finger. */
function FileChoices({ file, scope, close }: FileProps & { close: () => void }) {
  const { canAdd, canDiscard, hasHistory, hasBlame, add } = useAllowed({ file, scope })
  const [discarding, setDiscarding] = useState(false)
  const last = (what: (file: File) => void) => () => {
    close()
    what(file)
  }
  const cut = file.path.lastIndexOf("/")
  return (
    <>
      <DialogSubject
        icon={<Sticker kind={fileSticker(file.path)} size={32} />}
        name={file.path.slice(cut + 1)}
        place={file.path.slice(0, Math.max(cut, 0))}
      />
      <div className="flex flex-col gap-3">
        {discarding ? (
          <>
            <Actions destructive>
              <Action
                icon={file.kind === "new" ? <Trash2Icon /> : <Undo2Icon />}
                name={forGood(file)}
                onClick={last(discard)}
              />
            </Actions>
            <Actions>
              <Action icon={<XIcon />} name="Cancel" onClick={() => setDiscarding(false)} />
            </Actions>
          </>
        ) : (
          <>
            <Actions>
              {canAdd && <Action icon={<MessageSquarePlusIcon />} name={ADD} onClick={last(add)} />}
              {hasHistory && (
                <Action icon={<HistoryIcon />} name={HISTORY} onClick={last((which) => showHistory(which, scope))} />
              )}
              {hasBlame && (
                <Action
                  icon={<UserPenIcon />}
                  name={BLAME}
                  onClick={last((which) => showHistory(which, scope, true))}
                />
              )}
              <Action icon={<CopyIcon />} name={COPY} onClick={last(copyPath)} />
            </Actions>
            {canDiscard && (
              <Actions destructive>
                <Action icon={<Undo2Icon />} name={DISCARD} onClick={() => setDiscarding(true)} />
              </Actions>
            )}
          </>
        )}
      </div>
    </>
  )
}
