import { useQuery } from "@tanstack/react-query"
import { SettingButton } from "@veynode/chat"
import { useMode } from "@veynode/navigation/react"
import {
  Action,
  Actions,
  Button,
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogScroll,
  DialogTitle,
  DialogTrigger,
  Popover,
  PopoverContent,
  PopoverTrigger,
  toast,
} from "@veynode/ui"
import { ChevronDownIcon, ChevronRightIcon, CornerLeftUpIcon } from "lucide-react"
import { useEffect, useEffectEvent, useState } from "react"

import { Disconnected } from "../../data/link"
import type { Place } from "../../data/nodes"
import { connected } from "../../shell/connected"
import { tell } from "../../shell/tell"
import { FolderIcon } from "../../shell/FolderIcon"
import { folderName, NO_FOLDER } from "./folder-name"
import { folderQuery } from "./queries"

export type FolderPickerProps = {
  /** The computer it is on. */
  place: Place
  /** The folder the agent will work in, an absolute path. Without one it gets an empty folder of its own. */
  value: string | undefined
  /** Folders used before, the last one first. */
  recent: string[]
  onChange: (path: string | undefined) => void
}

/** The folder an agent works in: one used before, or any other by walking to it. */
export function FolderPicker({ place, value, recent, onChange }: FolderPickerProps) {
  const phone = useMode() === "stack"
  const [open, setOpen] = useState(false)
  const choose = (path?: string) => {
    onChange(path)
    setOpen(false)
  }
  const button = <SettingButton className="gap-1.5" aria-label={`Folder: ${value ? folderName(value) : "none"}`} />
  const label = (
    <>
      <FolderIcon place={place} path={value} size={20} flat={false} />
      <span className="truncate">{value ? folderName(value) : NO_FOLDER}</span>
      <ChevronDownIcon />
    </>
  )
  if (phone)
    return (
      <Dialog open={open} onOpenChange={(to) => setOpen(to)}>
        <DialogTrigger render={button}>{label}</DialogTrigger>
        {/* As high in every folder: what a finger is about to press stays where it is. */}
        <DialogContent className="h-[36rem] grid-rows-[auto_minmax(0,1fr)_auto] gap-4">
          <FolderChoices place={place} value={value} recent={recent} onChoose={choose} />
        </DialogContent>
      </Dialog>
    )
  // To close the toast about a folder is not to be done with the folders.
  const inToast = (at: EventTarget | null) => at instanceof Element && at.closest("[data-slot=toaster]") !== null
  const change = (to: boolean, event: Event) =>
    setOpen(to || inToast(event.target) || (event instanceof FocusEvent && inToast(event.relatedTarget)))
  return (
    <Popover open={open} onOpenChange={(to, { event }) => change(to, event)}>
      <PopoverTrigger render={button}>{label}</PopoverTrigger>
      <PopoverContent align="end" className="flex max-h-[min(420px,var(--available-height))] w-80 flex-col gap-1 p-1.5">
        {recent.length > 0 && (
          <div className="-mx-1.5 flex-none border-b px-1.5 pb-1.5">
            <p className="px-2 py-1 text-xs text-muted-foreground">Recent</p>
            {recent.map((path) => (
              <Row key={path} place={place} path={path} onClick={() => choose(path)}>
                {folderName(path)}
              </Row>
            ))}
          </div>
        )}
        <Walk place={place} from={value} onChoose={choose} />
        {value && (
          <Button variant="ghost" className="flex-none" onClick={() => choose()}>
            Work without a folder
          </Button>
        )}
      </PopoverContent>
    </Popover>
  )
}

/** The same for a finger. */
function FolderChoices({
  place,
  value,
  recent,
  onChoose,
}: {
  place: Place
  value: string | undefined
  recent: string[]
  onChoose: (path?: string) => void
}) {
  const { folder, problem, go } = useWalk(place, value)
  return (
    <>
      <DialogHeader className="pr-10">
        <DialogTitle className="leading-normal">Work in</DialogTitle>
      </DialogHeader>
      <DialogScroll className="flex scroll-pt-15 flex-col gap-3 *:flex-none">
        {recent.length > 0 && (
          <Actions>
            {recent.map((path) => (
              <Action
                key={path}
                icon={<FolderIcon place={place} path={path} size={20} flat={false} />}
                name={folderName(path)}
                chosen={path === value}
                onClick={() => onChoose(path)}
              />
            ))}
          </Actions>
        )}
        {/* The rows fade away under its foot, which at rest is the space over them. */}
        <div className="sticky top-0 z-10 -mb-3 flex flex-none items-center gap-1 bg-[linear-gradient(to_top,transparent,var(--popover)_0.75rem)] pt-1 pb-3 pl-3.5">
          <span className="min-w-0 flex-1 truncate text-sm text-muted-foreground">{folder?.path}</span>
          <Button
            variant="ghost"
            size="icon-lg"
            className="flex-none"
            aria-label="The folder above"
            disabled={!folder?.parent}
            onClick={() => go(folder?.parent ?? undefined)}
          >
            <CornerLeftUpIcon />
          </Button>
        </div>
        {problem && (
          <p role="alert" className="px-3.5 text-sm text-destructive">
            {problem}
          </p>
        )}
        {folder && folder.folders.length > 0 && (
          <Actions>
            {folder.folders.map((inside) => (
              <Action
                key={inside.path}
                icon={<FolderIcon place={place} path={inside.path} size={20} flat={false} />}
                name={inside.name}
                end={<ChevronRightIcon className="size-4 flex-none text-muted-foreground" />}
                onClick={() => go(inside.path)}
              />
            ))}
          </Actions>
        )}
      </DialogScroll>
      <DialogFooter>
        {value && (
          <Button variant="ghost" size="lg" onClick={() => onChoose()}>
            Work without a folder
          </Button>
        )}
        <Button size="lg" disabled={!folder} onClick={() => folder && onChoose(folder.path)}>
          <span className="truncate">Use {folder && folderName(folder.path)}</span>
        </Button>
      </DialogFooter>
    </>
  )
}

/** From folder to folder, starting in `from`. */
function useWalk(place: Place, from: string | undefined) {
  const [path, setPath] = useState(from)
  const asked = useQuery(folderQuery(place, path))
  // The one to start from may be gone: then from the home folder.
  const lost = asked.isError && path !== undefined && path === from
  const home = useQuery({ ...folderQuery(place, undefined), enabled: lost })
  const found = lost ? home.data : asked.data
  // The last one stays until the next is there, and where that cannot be opened.
  const [folder, setFolder] = useState(found)
  if (found && found !== folder) setFolder(found)
  const last = lost ? home : asked
  const waits = last.isPaused || last.error instanceof Disconnected
  /** Only where there is no folder to show, or it would push that down. */
  const problem = folder
    ? undefined
    : waits
      ? "Not connected"
      : last.isError
        ? "Your folders cannot be opened"
        : undefined
  const refused = useEffectEvent((error: Error) => {
    if (path === undefined) return
    if (error instanceof Disconnected) tell(error)
    else toast.error("This folder cannot be opened", { sticker: "folder", detail: folderName(path) })
  })
  useEffect(() => {
    if (asked.error) refused(asked.error)
  }, [asked.error])
  const go = (to: string | undefined) => {
    if (!connected(place.node)) return
    // The one that could not be opened may be chosen again.
    if (to === path) void asked.refetch()
    else setPath(to)
  }
  return { folder, problem, go }
}

function Walk({ place, from, onChoose }: { place: Place; from: string | undefined; onChoose: (path: string) => void }) {
  const { folder, problem, go } = useWalk(place, from)
  return (
    <>
      <div className="-mx-1.5 flex flex-none items-center gap-1 border-b px-1.5 pb-1 pl-3.5">
        <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground" title={folder?.path}>
          {folder?.path}
        </span>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="The folder above"
          disabled={!folder?.parent}
          onClick={() => go(folder?.parent ?? undefined)}
        >
          <CornerLeftUpIcon />
        </Button>
      </div>
      {/* It scrolls to the panel's edges, and away behind the button. */}
      <div className="-mx-1.5 -mt-1 -mb-5 min-h-28 flex-1 overflow-y-auto px-1.5 pt-1 pb-5">
        {problem && (
          <p role="alert" className="px-2 py-1 text-xs text-destructive">
            {problem}
          </p>
        )}
        {folder?.folders.map((inside) => (
          <Row key={inside.path} place={place} path={inside.path} onClick={() => go(inside.path)}>
            {inside.name}
          </Row>
        ))}
      </div>
      <Button className="relative z-10 flex-none" disabled={!folder} onClick={() => folder && onChoose(folder.path)}>
        <span className="truncate">Use {folder && folderName(folder.path)}</span>
      </Button>
    </>
  )
}

function Row({
  place,
  path,
  onClick,
  children,
}: {
  place: Place
  path: string
  onClick: () => void
  children: string
}) {
  return (
    <Button
      data-wide
      variant="ghost"
      title={path}
      onClick={onClick}
      className="w-full justify-start gap-2 px-2 font-normal"
    >
      <FolderIcon place={place} path={path} size={20} flat={false} />
      <span className="truncate">{children}</span>
    </Button>
  )
}
