import {
  ContextMenu,
  ContextMenuTrigger,
  Dialog,
  DialogContent,
  DialogSubject,
  DropdownMenuContent,
  fileSticker,
  Sticker,
  toast,
  useIsMobile,
} from "@veynode/ui"
import { CopyIcon, HistoryIcon, MessageSquarePlusIcon, Trash2Icon, Undo2Icon, UserPenIcon } from "lucide-react"
import { type ReactElement, type ReactNode, useRef, useState } from "react"

import type { GitFile } from "../git"
import { type Deed, DeedCards, DeedItems } from "./MoreMenu"
import { act, addToContext, change, placeOf, read, type Scope, useView } from "./store"

type File = Pick<GitFile, "path" | "kind"> & { version?: string }
type FileProps = { file: File; scope: Scope }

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

/** What can be done with a file: what its kind, the scope and the chat allow. */
function useFileDeeds({ file, scope }: FileProps): Deed[] {
  const { path, kind } = file
  const { takesFiles } = useView()
  const now = scope === "uncommitted" || scope === "wholeBranch"
  // One that is deleted is not there to be read, and one of a commit may be gone since.
  const canAdd = takesFiles && kind !== "deleted" && (now || scope === "chat")
  // What the conversation tells of may be in no repository.
  const hasHistory = scope !== "chat" && !(kind === "new" && (scope === "uncommitted" || scope.startsWith("stash:")))
  // A conflict ends with one of its sides, which are called by their names there.
  const canDiscard = scope === "uncommitted" && kind !== "conflict"
  const isNew = kind === "new"
  const add = () =>
    void addToContext([{ path: placeOf(path, scope) }]).catch((error: Error) => toast.error(error.message))
  return [
    ...(canAdd ? [{ name: "Add to Context", icon: <MessageSquarePlusIcon />, onClick: add }] : []),
    ...(hasHistory ? [{ name: "Show history", icon: <HistoryIcon />, onClick: () => showHistory(file, scope) }] : []),
    ...(hasHistory && kind !== "deleted"
      ? [{ name: "Blame", icon: <UserPenIcon />, onClick: () => showHistory(file, scope, true) }]
      : []),
    { name: "Copy path", icon: <CopyIcon />, onClick: () => copyPath(file) },
    ...(canDiscard
      ? [
          {
            name: "Discard changes",
            icon: isNew ? <Trash2Icon /> : <Undo2Icon />,
            // What cannot be taken back says what it does.
            sure: isNew ? "Delete this file" : "Back to the last commit",
            onClick: () => discard(file),
          },
        ]
      : []),
  ]
}

/** Mounted only while the menu is open: not each row of a long list has to hear of what changes. */
const FileMenuItems = (props: FileProps) => <DeedItems deeds={useFileDeeds(props)} />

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
  const deeds = useFileDeeds({ file, scope })
  const cut = file.path.lastIndexOf("/")
  return (
    <>
      <DialogSubject
        icon={<Sticker kind={fileSticker(file.path)} size={32} />}
        name={file.path.slice(cut + 1)}
        place={file.path.slice(0, Math.max(cut, 0))}
      />
      <DeedCards deeds={deeds} close={close} />
    </>
  )
}
