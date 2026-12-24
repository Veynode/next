import type { OverlayComponent } from "@veynode/navigation/react"
import { Action, Actions, DialogHeader, DialogSubject, DialogTitle, PageRow } from "@veynode/ui"
import { ArchiveIcon, ArchiveRestoreIcon, BotIcon, CopyIcon, PaletteIcon, PencilIcon, Trash2Icon } from "lucide-react"

import { useSessionOf } from "../../shell/use-session-of"
import { useWhere } from "./folder-name"
import { NAMES, useSessionActions } from "./SessionActions"
import { SessionIcon } from "./SessionIcon"
import { useAgentChoice } from "./use-agent-choice"
import { useArchive } from "./use-archive"

/** What can be done with a session, as a dialog, for a phone. */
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
          <Action icon={<PencilIcon />} name={NAMES.rename} onClick={() => rename(session)} />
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
          <Action
            icon={<CopyIcon />}
            name={NAMES.copy}
            onClick={() => {
              copyPath(session)
              close()
            }}
          />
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
