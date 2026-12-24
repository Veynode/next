import type { Session } from "@veynode/protocol"
import type { OverlayComponent } from "@veynode/navigation/react"
import {
  Action,
  Actions,
  DialogHeader,
  DialogSubject,
  DialogTitle,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  PageRow,
  toast,
} from "@veynode/ui"
import { ArchiveIcon, ArchiveRestoreIcon, BotIcon, CopyIcon, PaletteIcon, PencilIcon, Trash2Icon } from "lucide-react"

import { useAppNavigator } from "../../navigation"
import { AgentIcon } from "../../shell/AgentIcon"
import { useSessionOf } from "../../shell/use-session-of"
import { useWhere } from "./folder-name"
import { SessionIcon } from "./SessionIcon"
import { useAgentChoice } from "./use-agent-choice"
import { useArchive } from "./use-archive"

const RENAME = "Rename"
const AGENT = "Agent"
const ICON = "Change icon"
const COPY = "Copy folder path"
const ARCHIVE = "Archive"
const UNARCHIVE = "Unarchive"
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
    changeAgent: open("chat-agent"),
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
  const choice = useAgentChoice(session)
  const archive = useArchive(session)
  return (
    <>
      <DropdownMenuItem onClick={onRename}>{RENAME}</DropdownMenuItem>
      {choice && (
        <DropdownMenuSub>
          <DropdownMenuSubTrigger value={choice.agent.name} disabled={choice.isBusy}>
            <span className="flex-none">{AGENT}</span>
          </DropdownMenuSubTrigger>
          <DropdownMenuSubContent className="w-52">
            <DropdownMenuRadioGroup value={choice.agent.id} onValueChange={(id: string) => choice.choose(id)}>
              {choice.agents.map(({ id, name }) => (
                <DropdownMenuRadioItem key={id} value={id} closeOnClick>
                  <AgentIcon agent={id} />
                  <span className="truncate">{name}</span>
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
          </DropdownMenuSubContent>
        </DropdownMenuSub>
      )}
      {session.agent === undefined && <DropdownMenuItem onClick={() => changeIcon(session)}>{ICON}</DropdownMenuItem>}
      <DropdownMenuItem onClick={() => copyPath(session)}>{COPY}</DropdownMenuItem>
      {archive && (
        <DropdownMenuItem disabled={archive.isBusy} onClick={archive.change}>
          {archive.isArchived ? UNARCHIVE : ARCHIVE}
        </DropdownMenuItem>
      )}
      <DropdownMenuItem variant="destructive" onClick={() => remove(session)}>
        {DELETE}
      </DropdownMenuItem>
    </>
  )
}

/** As a dialog, for a phone. */
export const SessionDialog: OverlayComponent = ({ overlay, close }) => {
  const { session, missing } = useSessionOf(overlay)
  const { rename, changeAgent, changeIcon, copyPath, remove } = useSessionActions({ replace: true })
  const choice = useAgentChoice(session)
  const archive = useArchive(session)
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
          {choice && (
            <PageRow
              icon={<BotIcon />}
              name={AGENT}
              value={choice.agent.name}
              disabled={choice.isBusy}
              onClick={() => changeAgent(session)}
            />
          )}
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
          {archive && (
            <Action
              icon={archive.isArchived ? <ArchiveRestoreIcon /> : <ArchiveIcon />}
              name={archive.isArchived ? UNARCHIVE : ARCHIVE}
              disabled={archive.isBusy}
              onClick={() => {
                close()
                archive.change()
              }}
            />
          )}
        </Actions>
        <Actions destructive>
          <Action icon={<Trash2Icon />} name={DELETE} onClick={() => remove(session)} />
        </Actions>
      </div>
    </>
  )
}
