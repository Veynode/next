import { useMutation, useQuery } from "@tanstack/react-query"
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
  Input,
  Item,
  ItemMedia,
  Popover,
  PopoverContent,
  PopoverTrigger,
  Spinner,
  Sticker,
  toast,
} from "@veynode/ui"
import {
  ArrowRightIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  CornerLeftUpIcon,
  FolderPlusIcon,
  PlusIcon,
} from "lucide-react"
import { type FormEvent, useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from "react"

import { Disconnected } from "../../data/link"
import type { Place } from "../../data/nodes"
import { nodeMutation } from "../../data/queries"
import { connected } from "../../shell/connected"
import { newsOf } from "../../shell/reach"
import { tell } from "../../shell/tell"
import { FolderIcon } from "../../shell/FolderIcon"
import { useShake } from "../../shell/use-shake"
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
  /** It adds one to those there are: a + with these words. */
  adds?: string
}

/** The folder an agent works in: one used before, or any other by walking to it. */
export function FolderPicker({ place, value, recent, onChange, adds }: FolderPickerProps) {
  const phone = useMode() === "stack"
  const [open, setOpen] = useState(false)
  const choose = (path?: string) => {
    onChange(path)
    setOpen(false)
  }
  const button = (
    <SettingButton
      className="gap-1.5"
      aria-label={adds ?? `Folder: ${value ? folderName(value) : "none"}`}
      title={adds}
    />
  )
  const label = adds ? (
    <PlusIcon />
  ) : (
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
          <FolderChoices place={place} value={value} recent={recent} onChoose={choose} title={adds} />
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
      {/* As high in every folder, as for a finger. */}
      <PopoverContent
        align="start"
        className="flex h-[min(520px,var(--available-height))] w-80 flex-col gap-0 overflow-hidden p-0"
      >
        <Walk place={place} from={value} recent={recent} onChoose={choose} />
      </PopoverContent>
    </Popover>
  )
}

/** The same for a finger, in a dialog. */
export function FolderChoices({
  place,
  value,
  recent,
  onChoose,
  title = "Work in",
}: {
  place: Place
  value: string | undefined
  recent: string[]
  onChoose: (path?: string) => void
  title?: string | undefined
}) {
  const { folder, problem, go, naming, setNaming } = useWalk(place, value)
  return (
    <>
      <DialogHeader>
        <DialogTitle>{title}</DialogTitle>
      </DialogHeader>
      <DialogScroll className="flex scroll-pt-15 flex-col gap-3 *:flex-none">
        {recent.length > 0 && (
          <Actions>
            {recent.map((path) => (
              <Action
                key={path}
                icon={<FolderIcon place={place} path={path} size="row" />}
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
            aria-label="New folder"
            aria-expanded={naming}
            disabled={!folder}
            onClick={() => setNaming(!naming)}
          >
            <FolderPlusIcon />
          </Button>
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
        {folder && (naming || folder.folders.length > 0) && (
          <Actions>
            {naming && (
              <NewFolder forFinger place={place} inside={folder.path} onMade={go} onCancel={() => setNaming(false)} />
            )}
            {folder.folders.map((inside) => (
              <Action
                key={inside.path}
                icon={<FolderIcon place={place} path={inside.path} size="row" />}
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
      ? (newsOf(place) ?? "Not connected")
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
  /** Whether a new folder is being given its name, in the one that is shown. */
  const [naming, setNaming] = useState(false)
  const go = (to: string | undefined) => {
    if (!connected(place.node)) return
    setNaming(false)
    // The one that could not be opened may be chosen again.
    if (to === path) void asked.refetch()
    else setPath(to)
  }
  return { folder, problem, go, naming, setNaming }
}

/** A new folder, as the first row of the list, with its name still to be written. Once it is made one is in it, and still has to choose it: the name may be wrong. */
function NewFolder({
  forFinger = false,
  place,
  inside,
  onMade,
  onCancel,
}: {
  /** The rows are those of `Actions`. */
  forFinger?: boolean
  place: Place
  inside: string
  onMade: (path: string) => void
  onCancel: () => void
}) {
  const [name, setName] = useState("")
  const { mutate, isPending, error } = useMutation({
    ...nodeMutation("folder/create", place.node),
    onSuccess: ({ path }) => onMade(path),
  })
  const field = useShake(error)
  const submit = (e: FormEvent) => {
    e.preventDefault()
    // To React it is inside whatever the picker is in, which may be a form too.
    e.stopPropagation()
    if (name.trim() && !isPending) mutate({ path: inside, name })
  }
  const rest = (
    <>
      <Input
        ref={field}
        autoFocus
        data-bare=""
        // It looks as the names below do: the ground of its row says that it is a field.
        className={`-ml-px flex-1 bg-transparent! px-0 [--control:28px] ${forFinger ? "font-medium" : "md:text-sm pointer-coarse:text-base"}`}
        aria-label="Name of the new folder"
        placeholder="New folder"
        enterKeyHint="done"
        autoCapitalize="off"
        autoCorrect="off"
        spellCheck={false}
        value={name}
        onChange={(e) => setName(e.target.value)}
        onKeyDown={(e) => {
          if (e.key !== "Escape" || e.nativeEvent.isComposing) return
          // Only the name is given up, not the picker.
          e.stopPropagation()
          onCancel()
        }}
      />
      {name.trim() && (
        <Button
          type="submit"
          variant="ghost"
          size="icon-sm"
          className="-my-1 flex-none"
          aria-label="Create the folder"
          disabled={isPending}
        >
          {isPending ? <Spinner /> : <ArrowRightIcon />}
        </Button>
      )}
    </>
  )
  if (!forFinger)
    return (
      <form
        data-field=""
        className="flex h-8 items-center gap-2 rounded-[10px] bg-foreground/5 pr-0.5 pl-[9px]"
        onSubmit={submit}
      >
        <Sticker kind="folder" size={20} flat={false} />
        {rest}
      </form>
    )
  return (
    <div role="listitem">
      <Item size="sm" className="bg-foreground/5" render={<form data-field="" onSubmit={submit} />}>
        <ItemMedia variant="icon">
          <Sticker kind="folder" size="row" />
        </ItemMedia>
        {rest}
      </Item>
    </div>
  )
}

/** Those used before, and under them the folders one walks through: all in one that scrolls, or neither had room. */
function Walk({
  place,
  from,
  recent,
  onChoose,
}: {
  place: Place
  from: string | undefined
  recent: string[]
  onChoose: (path?: string) => void
}) {
  const { folder, problem, go, naming, setNaming } = useWalk(place, from)
  const scroll = useRef<HTMLDivElement>(null)
  const list = useRef<HTMLDivElement>(null)
  /** Who has scrolled into a folder begins at the first one in the next. */
  const toStart = useEffectEvent(() => {
    const [area, start] = [scroll.current!, list.current!.offsetTop]
    if (area.scrollTop > start) area.scrollTop = start
  })
  useLayoutEffect(() => toStart(), [folder?.path])
  return (
    <>
      <div ref={scroll} className="relative min-h-0 flex-1 scroll-pt-10 overflow-y-auto overscroll-contain">
        {recent.length > 0 && (
          <div className="p-1.5">
            <p className="px-2 py-1 text-xs text-muted-foreground">Recent</p>
            {recent.map((path) => (
              <Row key={path} place={place} path={path} onClick={() => onChoose(path)}>
                {folderName(path)}
              </Row>
            ))}
          </div>
        )}
        {/* What `list` measures: the bar itself says where it sticks. */}
        <div ref={list} />
        <div
          className={`sticky -top-px z-10 flex items-center gap-1 border-b bg-popover py-1 pr-1.5 pl-3.5 ${recent.length > 0 ? "border-t" : ""}`}
        >
          <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground" title={folder?.path}>
            {folder?.path}
          </span>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="New folder"
            aria-expanded={naming}
            disabled={!folder}
            onClick={() => setNaming(!naming)}
          >
            <FolderPlusIcon />
          </Button>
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
        <div className="p-1.5">
          {problem && (
            <p role="alert" className="px-2 py-1 text-xs text-destructive">
              {problem}
            </p>
          )}
          {naming && folder && (
            <NewFolder place={place} inside={folder.path} onMade={go} onCancel={() => setNaming(false)} />
          )}
          {folder?.folders.length === 0 && !naming && (
            <p className="px-2 py-1.5 text-muted-foreground">No folders in here</p>
          )}
          {folder?.folders.map((inside) => (
            <Row key={inside.path} place={place} path={inside.path} onClick={() => go(inside.path)}>
              {inside.name}
            </Row>
          ))}
        </div>
      </div>
      <div className="flex flex-none gap-1.5 border-t p-1.5">
        {from && (
          <Button variant="ghost" className="flex-none" onClick={() => onChoose()}>
            Work without a folder
          </Button>
        )}
        <Button className="min-w-0 flex-1" disabled={!folder} onClick={() => folder && onChoose(folder.path)}>
          <span className="truncate">Use {folder && folderName(folder.path)}</span>
        </Button>
      </div>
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
