import {
  SidebarGroup,
  SidebarMenu,
  SidebarMenuItem,
  SidebarMenuSub,
  SidebarMenuSubButton,
  SidebarMenuSubItem,
  Skeleton,
} from "@veynode/ui"

import { CHAT_ROW, FOLDER_CHATS, FOLDER_ROW, ROW_ICON } from "./list-look"

/** The folders and the chats in them: how long their names are, in % of what a row has room for. */
const FOLDERS = [
  { name: 34, chats: [76, 58, 68] },
  { name: 46, chats: [64, 82] },
  { name: 28, chats: [72, 50, 60] },
]

/** Where the list of chats will stand until the node has said what is in it. */
export function SessionListSkeleton() {
  return (
    <SidebarGroup
      role="status"
      aria-label="Loading chats"
      className="pointer-events-none group-data-[collapsible=icon]:hidden"
    >
      <SidebarMenu render={<div />}>
        {FOLDERS.map(({ name, chats }) => (
          <SidebarMenuItem key={name} render={<div />}>
            <div className={FOLDER_ROW}>
              <span className={ROW_ICON}>
                <Skeleton className="h-4 w-5 rounded-[5px] max-md:h-5 max-md:w-6" />
              </span>
              <Skeleton className="h-3 rounded-full" style={{ width: `${name}%` }} />
            </div>
            <SidebarMenuSub className={`-mt-px -mb-1 ${FOLDER_CHATS}`} render={<div />}>
              {chats.map((title) => (
                <SidebarMenuSubItem key={title} className={CHAT_ROW} render={<div />}>
                  <SidebarMenuSubButton render={<div />}>
                    <span className={ROW_ICON}>
                      <Skeleton className="size-4 rounded-full max-md:size-5" />
                    </span>
                    <Skeleton className="h-3 rounded-full" style={{ width: `${title}%` }} />
                  </SidebarMenuSubButton>
                </SidebarMenuSubItem>
              ))}
            </SidebarMenuSub>
          </SidebarMenuItem>
        ))}
      </SidebarMenu>
    </SidebarGroup>
  )
}
