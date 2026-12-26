import type { Session } from "@veynode/protocol"
import {
  copyText,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
} from "@veynode/ui"

import { useAppNavigator } from "../../navigation"
import { AgentIcon } from "../../shell/AgentIcon"
import { useAgentChoice } from "./use-agent-choice"
import { useArchive } from "./use-archive"
import { useDuplicate } from "./use-duplicate"
import { useFind } from "./use-find"
import { usePin } from "./use-pin"

/** What each is called, in the menu and in the dialog. */
export const NAMES = {
  rename: "Rename",
  pin: "Pin",
  unpin: "Unpin",
  find: "Find in chat",
  agent: "Agent",
  icon: "Change icon",
  duplicate: "Duplicate",
  copy: "Copy folder path",
  report: "Report an answer",
  archive: "Archive",
  unarchive: "Unarchive",
  remove: "Delete",
}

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
    /** Of a chat: in a terminal nobody knows what an agent wrote. */
    report: open("report"),
    copyPath: ({ cwd }: Session) => void copyText(cwd),
    /** Asks first. */
    remove: open("delete-chat"),
  }
}

/** As the items of a menu, on a wide screen: there a title is changed where it stands. */
export function SessionMenuItems({ session, onRename }: { session: Session; onRename: () => void }) {
  const { changeIcon, copyPath, report, remove } = useSessionActions()
  const choice = useAgentChoice(session)
  const archive = useArchive(session)
  const duplicate = useDuplicate(session)
  const find = useFind(session)
  const pin = usePin(session)
  return (
    <>
      <DropdownMenuItem onClick={onRename}>{NAMES.rename}</DropdownMenuItem>
      {pin && <DropdownMenuItem onClick={pin.change}>{pin.isPinned ? NAMES.unpin : NAMES.pin}</DropdownMenuItem>}
      {find && <DropdownMenuItem onClick={find}>{NAMES.find}</DropdownMenuItem>}
      {choice && (
        <DropdownMenuSub>
          <DropdownMenuSubTrigger value={choice.agent.name} disabled={choice.isBusy}>
            <span className="flex-none">{NAMES.agent}</span>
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
      {session.agent === undefined && (
        <DropdownMenuItem onClick={() => changeIcon(session)}>{NAMES.icon}</DropdownMenuItem>
      )}
      {duplicate && (
        <DropdownMenuItem disabled={duplicate.isBusy} onClick={duplicate.start}>
          {NAMES.duplicate}
        </DropdownMenuItem>
      )}
      <DropdownMenuItem onClick={() => copyPath(session)}>{NAMES.copy}</DropdownMenuItem>
      {session.agent !== undefined && (
        <DropdownMenuItem onClick={() => report(session)}>{NAMES.report}</DropdownMenuItem>
      )}
      {archive && (
        <DropdownMenuItem disabled={archive.isBusy} onClick={archive.change}>
          {archive.isArchived ? NAMES.unarchive : NAMES.archive}
        </DropdownMenuItem>
      )}
      <DropdownMenuItem variant="destructive" onClick={() => remove(session)}>
        {NAMES.remove}
      </DropdownMenuItem>
    </>
  )
}
