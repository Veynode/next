import type { Session } from "@veynode/protocol"
import type { OverlayComponent } from "@veynode/navigation/react"
import { Action, Actions, DialogHeader, DialogSubject, DialogTitle, DropdownMenuItem, toast } from "@veynode/ui"
import { CopyIcon, PaletteIcon, PencilIcon, Trash2Icon } from "lucide-react"

import { useAppNavigator } from "../../navigation"
import { useSessionOf } from "../../shell/use-session-of"
import { useWhere } from "./folder-name"
import { SessionIcon } from "./SessionIcon"

const RENAME = "Rename"
const ICON = "Change icon"
const COPY = "Copy folder path"
const DELETE = "Delete"

/**
 * What can be done with a session, wherever it is offered. `replace`: from a dialog, which the next one takes the place
 * of. Closing the one and then opening the other takes a turn, and iOS has no keyboard for a field that comes after it.
 */
export function useSessionActions({ replace = false } = {}) {
  const navigator = useAppNavigator()
  const open = (overlay: string) => (session: Session) => navigator.openOverlay(overlay, { param: session.id, replace })
  return {
    rename: open("rename"),
    /** Of a terminal: a chat has its agent's. */
    changeIcon: open("terminal-icon"),
    copyPath: ({ cwd }: Session) =>
      // A page that did not come over HTTPS has no clipboard.
      void (async () => globalThis.navigator.clipboard.writeText(cwd))().catch(() => toast.error("Could not copy")),
    /** Asks first. */
    remove: open("delete-chat"),
  }
}

/** As the items of a menu, on a wide screen: there a title is changed where it stands. */
export function SessionMenuItems({ session, onRename }: { session: Session; onRename: () => void }) {
  const { changeIcon, copyPath, remove } = useSessionActions()
  return (
    <>
      <DropdownMenuItem onClick={onRename}>{RENAME}</DropdownMenuItem>
      {session.agent === undefined && <DropdownMenuItem onClick={() => changeIcon(session)}>{ICON}</DropdownMenuItem>}
      <DropdownMenuItem onClick={() => copyPath(session)}>{COPY}</DropdownMenuItem>
      <DropdownMenuItem variant="destructive" onClick={() => remove(session)}>
        {DELETE}
      </DropdownMenuItem>
    </>
  )
}

/** As a dialog, for a phone. */
export const SessionDialog: OverlayComponent = ({ overlay, close }) => {
  const { session, missing } = useSessionOf(overlay)
  const { rename, changeIcon, copyPath, remove } = useSessionActions({ replace: true })
  const where = useWhere()
  if (!session)
    return (
      <DialogHeader className="pr-10">
        <DialogTitle className="leading-normal">{missing}</DialogTitle>
      </DialogHeader>
    )
  return (
    <>
      <DialogSubject icon={<SessionIcon session={session} size={28} />} name={session.title} place={where(session)} />
      <div className="flex flex-col gap-3">
        <Actions>
          <Action icon={<PencilIcon />} name={RENAME} onClick={() => rename(session)} />
          {session.agent === undefined && (
            <Action icon={<PaletteIcon />} name={ICON} onClick={() => changeIcon(session)} />
          )}
          <Action
            icon={<CopyIcon />}
            name={COPY}
            onClick={() => {
              copyPath(session)
              close()
            }}
          />
        </Actions>
        <Actions destructive>
          <Action icon={<Trash2Icon />} name={DELETE} onClick={() => remove(session)} />
        </Actions>
      </div>
    </>
  )
}
