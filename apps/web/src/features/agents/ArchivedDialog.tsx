import type { OverlayComponent } from "@veynode/navigation/react"
import { Button, DialogHeader, DialogScroll, DialogTitle } from "@veynode/ui"
import { VirtualList } from "@veynode/virtual-list"
import { ArchiveRestoreIcon } from "lucide-react"

import { useNodes } from "../../data/node"
import { useAppNavigator } from "../../navigation"
import { folderName, NO_FOLDER } from "./folder-name"
import { ChatRow, samples } from "./PastChats"
import { SessionIcon } from "./SessionIcon"
import { useSessionLink } from "./session-link"
import { isArchived, unarchive } from "./use-archive"
import { dayOf } from "./when"

/** The chats of all computers that the person has put away, the last one first. */
export const ArchivedDialog: OverlayComponent = ({ close }) => {
  const navigator = useAppNavigator()
  const linkTo = useSessionLink()
  const chats = useNodes()
    .sessions.filter(isArchived)
    .toSorted((a, b) => b.archivedAt! - a.archivedAt!)
  return (
    <>
      <DialogHeader className="pr-10">
        <DialogTitle className="leading-normal">Archived chats</DialogTitle>
      </DialogHeader>
      <DialogScroll className="max-h-[min(26rem,50dvh)] px-3">
        {chats.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">No chat is archived</p>
        ) : (
          <VirtualList items={chats} samples={samples} height={(_chat, _width, by) => by.row}>
            {(chat) => (
              <div className="flex items-center gap-1">
                <div className="min-w-0 flex-1">
                  <ChatRow
                    icon={<SessionIcon session={chat} size={20} />}
                    title={chat.title}
                    detail={`${chat.noFolder ? NO_FOLDER : folderName(chat.cwd)} · ${dayOf(chat.archivedAt!)}`}
                    path={chat.cwd}
                    onClick={() => {
                      close()
                      navigator.navigate(linkTo(chat.id))
                    }}
                  />
                </div>
                <Button
                  variant="ghost"
                  size="icon"
                  className="flex-none"
                  aria-label={`Unarchive ${chat.title}`}
                  title="Unarchive"
                  onClick={() => unarchive(chat)}
                >
                  <ArchiveRestoreIcon />
                </Button>
              </div>
            )}
          </VirtualList>
        )}
      </DialogScroll>
    </>
  )
}
