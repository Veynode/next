import { Link } from "@veynode/navigation/react"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
  SidebarGroup,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@veynode/ui"
import { PinIcon } from "lucide-react"

import { FolderIcon } from "../../shell/FolderIcon"
import { type Folder, markIn } from "./folders"
import { nameOf } from "./pins"
import { SessionIcon } from "./SessionIcon"
import type { useSessionLink } from "./session-link"
import { StatusMark } from "./StatusMark"

/** A menu is not for looking through hundreds: the others are in the list. */
const MOST = 12

type FoldedFoldersProps = {
  folders: Folder[]
  /** The session whose page is open. */
  open: string | undefined
  linkTo: ReturnType<typeof useSessionLink>
  /** The list is shown again, and this folder in it. */
  onUnfold: (key: string) => void
}

/** The folders while the sidebar is folded to its icons. The chats of one are in a menu beside its icon. */
/** It comes up under a pointer that passes by, while the person writes elsewhere. Base UI's types do not have this one. */
const KEEPS_FOCUS = { initialFocus: false }

export function FoldedFolders({ folders, open, linkTo, onUnfold }: FoldedFoldersProps) {
  const { setOpen } = useSidebar()
  return (
    <SidebarGroup aria-label="Folders">
      <SidebarMenu>
        {folders.map((folder) => {
          const { key, place, placeOf, inside } = folder
          const mark = markIn(folder, open)
          const { cwd, noFolder } = inside[0]!
          return (
            <SidebarMenuItem key={key}>
              <DropdownMenu>
                <DropdownMenuTrigger
                  openOnHover
                  delay={80}
                  closeDelay={120}
                  render={
                    <SidebarMenuButton aria-label={nameOf(folder)} isActive={inside.some(({ id }) => id === open)} />
                  }
                >
                  {place ? (
                    <FolderIcon place={place} path={noFolder ? undefined : cwd} size={24} />
                  ) : (
                    <PinIcon className="text-muted-foreground" />
                  )}
                </DropdownMenuTrigger>
                {mark && (
                  <span className="pointer-events-none absolute -right-1 -bottom-1">
                    <StatusMark mark={mark} />
                  </span>
                )}
                <DropdownMenuContent side="right" sideOffset={10} className="w-64" {...KEEPS_FOCUS}>
                  <DropdownMenuGroup>
                    <DropdownMenuLabel
                      className="truncate"
                      title={place && (place.id === undefined ? cwd : `${cwd} · ${place.name}`)}
                    >
                      {nameOf(folder)}
                    </DropdownMenuLabel>
                    {inside.slice(0, MOST).map((session) => (
                      <DropdownMenuItem
                        key={session.id}
                        className={`${session.id === open ? "bg-accent" : ""} ${folder.under.has(session.id) ? "pl-8" : ""}`}
                        render={<Link to={linkTo(session.id)} prepare={session.agent !== undefined} />}
                      >
                        <SessionIcon session={session} size={16} />
                        <span className="min-w-0 flex-1 truncate">{session.title}</span>
                        <StatusMark mark={markIn({ placeOf, inside: [session] }, open)} />
                      </DropdownMenuItem>
                    ))}
                    {inside.length > MOST && (
                      <DropdownMenuItem
                        onClick={() => {
                          onUnfold(key)
                          setOpen(true)
                        }}
                      >
                        All {inside.length} chats
                      </DropdownMenuItem>
                    )}
                  </DropdownMenuGroup>
                </DropdownMenuContent>
              </DropdownMenu>
            </SidebarMenuItem>
          )
        })}
      </SidebarMenu>
    </SidebarGroup>
  )
}
