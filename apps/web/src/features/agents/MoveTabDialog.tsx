import type { OverlayComponent } from "@veynode/navigation/react"
import { DialogHeader, DialogScroll, DialogTitle } from "@veynode/ui"
import { VirtualList } from "@veynode/virtual-list"

import { usePlace } from "../../data/node"
import { MOVE_TO_CHAT, tabIn } from "../bench/tab-menu"
import { useSendTab } from "../bench/use-tabs"
import { folderName } from "./folder-name"
import { ChatRow, samples } from "./PastChats"
import { SessionIcon } from "./SessionIcon"

/** The chats a tab can go to: those of its computer, the last used first. The overlay is about `<session>:<tab>`. */
export const MoveTabDialog: OverlayComponent = ({ overlay, close }) => {
  const { sessionId, tabId } = tabIn(overlay.param)
  const { sessions } = usePlace(sessionId).view
  const send = useSendTab()
  const chats = sessions
    .filter(({ id, archivedAt }) => id !== sessionId && archivedAt === undefined)
    .toSorted((a, b) => b.updatedAt - a.updatedAt)
  return (
    <>
      <DialogHeader className="pr-10">
        <DialogTitle className="leading-normal">{MOVE_TO_CHAT}</DialogTitle>
      </DialogHeader>
      <DialogScroll className="max-h-[min(26rem,50dvh)] px-3">
        {chats.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">There are no other chats</p>
        ) : (
          <VirtualList items={chats} samples={samples} height={(_chat, _width, by) => by.row}>
            {(chat) => (
              <ChatRow
                icon={<SessionIcon session={chat} size={20} />}
                title={chat.title}
                detail={folderName(chat.cwd)}
                path={chat.cwd}
                onClick={() => {
                  close()
                  send(sessionId, tabId, chat.id)
                }}
              />
            )}
          </VirtualList>
        )}
      </DialogScroll>
    </>
  )
}
