import type { OverlayComponent } from "@veynode/navigation/react"
import { DialogHeader, DialogScroll, DialogTitle } from "@veynode/ui"
import { VirtualList } from "@veynode/virtual-list"

import { useNodes, usePlace } from "../../data/node"
import { MOVE_TO_CHAT, tabIn } from "../bench/tab-menu"
import { canTake } from "../bench/send-tab"
import { useSendTab } from "../bench/use-tabs"
import { folderName } from "./folder-name"
import { ChatRow, samples } from "./PastChats"
import { SessionIcon } from "./SessionIcon"
import { isArchived } from "./use-archive"

/** The chats a tab can go to: those of its computer, and for a screen those of all, the last used first. The overlay is about `<session>:<tab>`. */
export const MoveTabDialog: OverlayComponent = ({ overlay, close }) => {
  const { sessionId, tabId } = tabIn(overlay.param)
  const { sessions, places } = useNodes()
  const { name, node } = usePlace(sessionId)
  const tab = node.tabsOf(sessionId).find(({ id }) => id === tabId)
  const send = useSendTab()
  const chats = sessions
    .filter((chat) => tab && !isArchived(chat) && canTake(sessionId, tab, chat.id))
    .toSorted((a, b) => b.updatedAt - a.updatedAt)
  return (
    <>
      <DialogHeader className="pr-10">
        <DialogTitle className="leading-normal">{MOVE_TO_CHAT}</DialogTitle>
      </DialogHeader>
      <DialogScroll className="max-h-[min(26rem,50dvh)] px-3">
        {chats.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">
            {places.length > 1 ? `There are no chats on ${name} it can go to` : "There are no other chats"}
          </p>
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
                  if (tab) send(sessionId, tab, chat.id)
                }}
              />
            )}
          </VirtualList>
        )}
      </DialogScroll>
    </>
  )
}
