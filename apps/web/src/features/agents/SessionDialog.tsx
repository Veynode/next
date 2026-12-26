import type { OverlayComponent } from "@veynode/navigation/react"
import { Action, Actions, DialogSubject, PageRow } from "@veynode/ui"
import {
  ArchiveIcon,
  ArchiveRestoreIcon,
  BotIcon,
  CopyIcon,
  CopyPlusIcon,
  FlagIcon,
  PaletteIcon,
  PencilIcon,
  PinIcon,
  PinOffIcon,
  TextSearchIcon,
  Trash2Icon,
} from "lucide-react"

import { Missing } from "../../shell/Missing"
import { useSessionOf } from "../../shell/use-session-of"
import { useWhere } from "./folder-name"
import { NAMES, useSessionActions } from "./SessionActions"
import { SessionIcon } from "./SessionIcon"
import { useAgentChoice } from "./use-agent-choice"
import { useArchive } from "./use-archive"
import { useDuplicate } from "./use-duplicate"
import { useFind } from "./use-find"
import { usePin } from "./use-pin"

/** What can be done with a session, as a dialog, for a phone. */
export const SessionDialog: OverlayComponent = ({ overlay, close }) => {
  const { session, missing } = useSessionOf(overlay)
  const { rename, changeAgent, changeIcon, copyPath, report, remove } = useSessionActions({ replace: true })
  const choice = useAgentChoice(session)
  const archive = useArchive(session)
  const duplicate = useDuplicate(session)
  const find = useFind(session)
  const pin = usePin(session)
  const where = useWhere()
  if (!session) return <Missing>{missing}</Missing>
  return (
    <>
      <DialogSubject icon={<SessionIcon session={session} size={28} />} name={session.title} place={where(session)} />
      <div className="flex flex-col gap-3">
        <Actions>
          <Action icon={<PencilIcon />} name={NAMES.rename} onClick={() => rename(session)} />
          {pin && (
            <Action
              icon={pin.isPinned ? <PinOffIcon /> : <PinIcon />}
              name={pin.isPinned ? NAMES.unpin : NAMES.pin}
              onClick={() => {
                close()
                pin.change()
              }}
            />
          )}
          {find && (
            <Action
              icon={<TextSearchIcon />}
              name={NAMES.find}
              onClick={() => {
                close()
                find()
              }}
            />
          )}
          {choice && (
            <PageRow
              icon={<BotIcon />}
              name={NAMES.agent}
              value={choice.agent.name}
              disabled={choice.isBusy}
              onClick={() => changeAgent(session)}
            />
          )}
          {session.agent === undefined && (
            <Action icon={<PaletteIcon />} name={NAMES.icon} onClick={() => changeIcon(session)} />
          )}
          {duplicate && (
            <Action
              icon={<CopyPlusIcon />}
              name={NAMES.duplicate}
              disabled={duplicate.isBusy}
              onClick={() => {
                close()
                duplicate.start()
              }}
            />
          )}
          <Action
            icon={<CopyIcon />}
            name={NAMES.copy}
            onClick={() => {
              copyPath(session)
              close()
            }}
          />
          {session.agent !== undefined && (
            <Action icon={<FlagIcon />} name={NAMES.report} onClick={() => report(session)} />
          )}
          {archive && (
            <Action
              icon={archive.isArchived ? <ArchiveRestoreIcon /> : <ArchiveIcon />}
              name={archive.isArchived ? NAMES.unarchive : NAMES.archive}
              disabled={archive.isBusy}
              onClick={() => {
                close()
                archive.change()
              }}
            />
          )}
        </Actions>
        <Actions destructive>
          <Action icon={<Trash2Icon />} name={NAMES.remove} onClick={() => remove(session)} />
        </Actions>
      </div>
    </>
  )
}
