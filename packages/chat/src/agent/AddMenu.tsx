import type { AvailableCommand, SessionConfigOption } from "@veynode/protocol"
import {
  Actions,
  DialogTrigger,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuFilter,
  DropdownMenuItem,
  DropdownMenuSearch,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuTrigger,
  Spinner,
  Sticker,
  type StickerKind,
  useIsMobile,
  useMediaQuery,
} from "@veynode/ui"
import { type ReactElement, useRef } from "react"

import { Choices, nameOf, type OnConfigure, type Select, Setting, settingOf, SubTrigger } from "./choices"
import { commandIn, skillsOf } from "./commands"
import { ChoiceRows, PageRow, SearchedRows, SettingRows, Sheet } from "./SettingSheet"

/** Where something to send along is. `folder`: on the chat's computer, the others on this device. */
export type Source = "camera" | "photos" | "files" | "folder"

const SOURCES: Record<Source, { name: string; sticker: StickerKind }> = {
  camera: { name: "Camera", sticker: "camera" },
  photos: { name: "Photos", sticker: "picture" },
  files: { name: "Files", sticker: "doc" },
  folder: { name: "Folder", sticker: "folder" },
}
/** What an agent calls its mode: how much it does without asking. */
const PERMISSIONS = "Permissions"
/** More than these are searched. */
const SEEN_AT_ONCE = 6

export type AddMenuProps = {
  /** The + itself. */
  button: ReactElement
  /** The chat has a folder to choose from. */
  hasFolder: boolean
  onSource: (source: Source) => void
  config: SessionConfigOption[]
  onConfigure: OnConfigure
  commands: AvailableCommand[]
  /** The agent is on its way, and tells its mode and its commands when it is here. */
  starting: boolean
  /** The words that are written: one of the commands may be in them. */
  text: string
  onCommand: (name: string) => void
  /** The field the words go on in, after a command was chosen. */
  editor: () => HTMLElement | null | undefined
}

/**
 * What goes with the words: pictures and files, the mode the agent works in, and one of its skills. An agent that does
 * not mark them has its commands. In a menu, on a phone in a sheet.
 */
export function AddMenu(props: AddMenuProps) {
  const { button, hasFolder, onSource, config, onConfigure, commands, starting, text, onCommand, editor } = props
  const phone = useIsMobile()
  const touch = useMediaQuery("(pointer: coarse)")
  const toWords = useRef(false)
  const sources: Source[] = [...(touch ? (["camera"] as const) : []), "photos", "files"]
  if (hasFolder) sources.push("folder")

  const skills = skillsOf(commands)
  const [kind, offered] = skills.length > 0 ? (["skill", skills] as const) : (["command", commands] as const)
  const shared: SharedProps = {
    button,
    sources,
    onSource: (source) => {
      // What it opens has the focus next.
      if (source === "folder") toWords.current = false
      onSource(source)
    },
    mode: settingOf(config, "mode"),
    onConfigure,
    waits: starting && offered.length === 0,
    title: kind === "skill" ? "Skills" : "Commands",
    search: { label: `Search ${kind}s`, empty: `No ${kind} has these words` },
    searched: offered.length > SEEN_AT_ONCE,
    rows: {
      value: commandIn(text, commands) ?? "",
      choices: offered.map(({ name, description }) => ({
        value: name,
        // Codex has its skills with a $.
        name: kind === "skill" ? name.replace(/^\$/, "") : `/${name}`,
        description,
      })),
      onChoose: (name) => {
        toWords.current = true
        onCommand(name)
      },
    },
    // Whoever was writing goes on.
    onOpen: () => {
      toWords.current = document.activeElement === editor()
    },
    backTo: () => (toWords.current ? editor() : undefined),
  }
  return phone ? <AddSheet {...shared} /> : <AddDropdown {...shared} />
}

type SharedProps = {
  button: ReactElement
  sources: Source[]
  onSource: (source: Source) => void
  mode: Select | undefined
  onConfigure: OnConfigure
  waits: boolean
  title: string
  search: { label: string; empty: string }
  searched: boolean
  rows: Parameters<typeof ChoiceRows>[0]
  onOpen: () => void
  /** Where the focus goes when it closes, if not to the +. */
  backTo: () => HTMLElement | null | undefined
}

function AddDropdown(props: SharedProps) {
  const { button, sources, onSource, mode, onConfigure, waits, title, search, searched, rows, onOpen, backTo } = props
  const trigger = <SubTrigger icon={<Sticker kind="cards" size={20} />} name={title} />
  const width = "w-80 max-w-(--available-width)"
  return (
    <DropdownMenu
      onOpenChange={(to) => to && onOpen()}
      // Not as it closes: then a menu in it gives the focus to the + after this one.
      onOpenChangeComplete={(to) => !to && backTo()?.focus()}
    >
      <DropdownMenuTrigger render={button} />
      {/* 8px over the capsule, and from its edge: the + is 4px inside. */}
      <DropdownMenuContent side="top" sideOffset={12} alignOffset={-4} className="w-60">
        {sources.map((source) => (
          <DropdownMenuItem key={source} onClick={() => onSource(source)}>
            <Sticker kind={SOURCES[source].sticker} size={20} />
            {SOURCES[source].name}
          </DropdownMenuItem>
        ))}
        {(mode || waits || rows.choices.length > 0) && <DropdownMenuSeparator />}
        {mode && (
          <DropdownMenuSub>
            <SubTrigger icon={<Sticker kind="gear" size={20} />} name={PERMISSIONS} value={nameOf(mode)} />
            <DropdownMenuSubContent className="w-72 max-w-(--available-width)">
              <Setting option={mode} onConfigure={onConfigure} />
            </DropdownMenuSubContent>
          </DropdownMenuSub>
        )}
        {waits ? (
          <div className="grid h-9 place-items-center">
            <Spinner />
          </div>
        ) : searched ? (
          <DropdownMenuFilter>
            <DropdownMenuSub>
              {trigger}
              <DropdownMenuSubContent
                className={`flex max-h-[min(26rem,var(--available-height))] flex-col overflow-hidden ${width}`}
              >
                <DropdownMenuSearch {...search}>
                  <Choices {...rows} brief />
                </DropdownMenuSearch>
              </DropdownMenuSubContent>
            </DropdownMenuSub>
          </DropdownMenuFilter>
        ) : (
          rows.choices.length > 0 && (
            <DropdownMenuSub>
              {trigger}
              <DropdownMenuSubContent className={width}>
                <Choices {...rows} brief />
              </DropdownMenuSubContent>
            </DropdownMenuSub>
          )
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

/** The same for a finger. */
function AddSheet(props: SharedProps) {
  const { button, sources, onSource, mode, onConfigure, waits, title, search, searched, rows, onOpen, backTo } = props
  return (
    <Sheet
      trigger={<DialogTrigger render={button} />}
      title="Add"
      tall={waits || searched}
      pages={{
        ...(mode && {
          mode: {
            title: PERMISSIONS,
            content: (close) => <SettingRows option={mode} onConfigure={onConfigure} close={close} />,
          },
        }),
      }}
      onOpen={onOpen}
      finalFocus={() => backTo() ?? true}
    >
      {({ close, go }) => {
        const brief = {
          ...rows,
          brief: true,
          onChoose: (name: string) => {
            rows.onChoose(name)
            close()
          },
        }
        return (
          <>
            <div className="grid flex-none auto-cols-fr grid-flow-col gap-2">
              {sources.map((source) => (
                <button
                  key={source}
                  type="button"
                  data-slot="add-source"
                  onClick={() => {
                    onSource(source)
                    close()
                  }}
                >
                  <Sticker kind={SOURCES[source].sticker} size={36} />
                  {SOURCES[source].name}
                </button>
              ))}
            </div>
            {mode && (
              <div className="flex-none">
                <Actions>
                  <PageRow name={PERMISSIONS} value={nameOf(mode)} onClick={() => go("mode")} />
                </Actions>
              </div>
            )}
            {waits ? (
              <Spinner className="m-auto" />
            ) : searched ? (
              <SearchedRows {...brief} {...search} />
            ) : (
              rows.choices.length > 0 && (
                <section className="flex flex-col gap-1.5">
                  <h3 className="px-3.5 text-sm text-muted-foreground">{title}</h3>
                  <ChoiceRows {...brief} />
                </section>
              )
            )}
          </>
        )
      }}
    </Sheet>
  )
}
