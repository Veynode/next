import type { Command, SessionConfigOption } from "@veynode/protocol"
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
  PageRow,
  Spinner,
  Sticker,
  type StickerKind,
  useIsMobile,
  useMediaQuery,
} from "@veynode/ui"
import { type ReactElement, useRef } from "react"

import { Choices, modeNameOf, modeTitleOf, type OnConfigure, type Select, settingOf, SubTrigger } from "./choices"
import { commandIn } from "./commands"
import { ChoiceRows, SearchedRows, SettingRows, Sheet } from "./SettingSheet"
import type { Mention } from "./use-suggestions"

/** Where something to send along is. `folder`: on the chat's computer, the others on this device. */
export type Source = "camera" | "photos" | "files" | "folder"

const SOURCES: Record<Source, { name: string; sticker: StickerKind }> = {
  camera: { name: "Camera", sticker: "camera" },
  photos: { name: "Photos", sticker: "picture" },
  files: { name: "Files", sticker: "doc" },
  folder: { name: "Folder", sticker: "folder" },
}
const LATER = "Send later"
const MENTION = "Mention"
const MENTION_SEARCH = { label: "Search Apps, tabs, chats and more", empty: "Nothing has these words" }
/** More than these are searched. */
const SEEN_AT_ONCE = 6
const isLong = ({ choices }: Rows) => choices.length > SEEN_AT_ONCE

export type AddMenuProps = {
  /** The + itself. */
  button: ReactElement
  /** The chat has a folder to choose from. */
  hasFolder: boolean
  onSource: (source: Source) => void
  /** Sends what is written at a time. Undefined: nothing is there to send, and the menu does not speak of it. */
  onLater?: (() => void) | undefined
  config: SessionConfigOption[]
  onConfigure: OnConfigure
  commands: Command[]
  /** The agent is on its way, and tells its mode and its commands when it is here. */
  starting: boolean
  /** The words that are written: one of the commands may be in them. */
  text: string
  onCommand: (name: string) => void
  /** What can be named with an @ in the words. Undefined: nothing can. */
  mentions: Mention[] | undefined
  /** Puts an @ with this name into the words. Empty: the sign alone, which asks for a file. */
  onMention: (name: string) => void
  /** The field the words go on in, after a command was chosen. */
  editor: () => HTMLElement | null | undefined
}

/**
 * What goes with the words: pictures and files, what can be named with an @, and one of the agent's skills. An agent that does not mark them has its
 * commands. In a menu, on a phone in a sheet, which also has the mode the agent works in: there is no room under the
 * composer (`ConfigBar`).
 */
export function AddMenu(props: AddMenuProps) {
  const { button, hasFolder, onSource, onLater, config, onConfigure, commands, starting, text, onCommand, editor } =
    props
  const { mentions, onMention } = props
  const phone = useIsMobile()
  const touch = useMediaQuery("(pointer: coarse)")
  const toWords = useRef(false)
  const sources: Source[] = [...(touch ? (["camera"] as const) : []), "photos", "files"]
  if (hasFolder) sources.push("folder")

  const firstOf = new Map<string, number>()
  for (const [i, { name }] of (mentions ?? []).entries()) if (!firstOf.has(name)) firstOf.set(name, i)
  const skills = commands.filter(({ isSkill }) => isSkill)
  const [kind, offered] = skills.length > 0 ? (["skill", skills] as const) : (["command", commands] as const)
  const shared: SharedProps = {
    button,
    sources,
    onSource: (source) => {
      // What it opens has the focus next.
      if (source === "folder") toWords.current = false
      onSource(source)
    },
    onLater:
      onLater &&
      (() => {
        toWords.current = false
        onLater()
      }),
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
    mentions: mentions && {
      // None is chosen: no name has this sign.
      value: "@",
      choices: [
        {
          value: "",
          name: "File or folder",
          description: "Type a part of its name",
          icon: <Sticker kind="doc" size={20} />,
        },
        // A name is there once, though a chat and an app may both have it: in the words they are the same.
        ...mentions
          .filter(({ name }, i) => firstOf.get(name) === i)
          .map(({ name, detail, icon }) => ({ value: name, name, description: detail, icon })),
      ],
      onChoose: (name) => {
        toWords.current = true
        onMention(name)
      },
    },
    // Whoever was writing goes on.
    onOpen: () => {
      toWords.current = document.activeElement === editor()
    },
    backTo: () => (toWords.current ? editor() : undefined),
  }
  if (!phone) return <AddDropdown {...shared} />
  return <AddSheet {...shared} mode={settingOf(config, "mode")} onConfigure={onConfigure} />
}

type Rows = Parameters<typeof ChoiceRows>[0]
type SharedProps = {
  button: ReactElement
  sources: Source[]
  onSource: (source: Source) => void
  onLater: (() => void) | undefined
  waits: boolean
  title: string
  search: { label: string; empty: string }
  searched: boolean
  rows: Rows
  mentions: Rows | undefined
  onOpen: () => void
  /** Where the focus goes when it closes, if not to the +. */
  backTo: () => HTMLElement | null | undefined
}

function AddDropdown(props: SharedProps) {
  const { button, sources, onSource, onLater, waits, title, search, searched, rows, mentions, onOpen, backTo } = props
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
        {onLater && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={onLater}>
              <Sticker kind="calendar" size={20} />
              {LATER}
            </DropdownMenuItem>
          </>
        )}
        {(mentions || waits || rows.choices.length > 0) && <DropdownMenuSeparator />}
        {mentions && (
          <SearchedSub
            icon="globe"
            title={MENTION}
            search={MENTION_SEARCH}
            rows={mentions}
            searched={isLong(mentions)}
          />
        )}
        {waits ? (
          <div className="grid h-9 place-items-center">
            <Spinner />
          </div>
        ) : (
          rows.choices.length > 0 && (
            <SearchedSub icon="cards" title={title} search={search} rows={rows} searched={searched} />
          )
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

type SearchedSubProps = Pick<SharedProps, "title" | "search" | "searched" | "rows"> & { icon: StickerKind }

/** A menu in the menu, with a field to search it when it is long. */
function SearchedSub({ icon, title, search, searched, rows }: SearchedSubProps) {
  const trigger = <SubTrigger icon={<Sticker kind={icon} size={20} />} name={title} />
  const width = "w-80 max-w-(--available-width)"
  if (!searched)
    return (
      <DropdownMenuSub>
        {trigger}
        <DropdownMenuSubContent className={width}>
          <Choices {...rows} brief />
        </DropdownMenuSubContent>
      </DropdownMenuSub>
    )
  return (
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
  )
}

/** Its rows in the sheet, which closes with the choice. */
const closing = (rows: Rows, close: () => void): Rows => ({
  ...rows,
  brief: true,
  onChoose: (name) => {
    rows.onChoose(name)
    close()
  },
})

/** The same for a finger. What is long has a page of its own, with all of the sheet for it. */
function AddSheet(props: SharedProps & { mode: Select | undefined; onConfigure: OnConfigure }) {
  const {
    button,
    sources,
    onSource,
    onLater,
    mode,
    onConfigure,
    waits,
    title,
    search,
    searched,
    rows,
    onOpen,
    backTo,
  } = props
  const { mentions } = props
  return (
    <Sheet
      trigger={<DialogTrigger render={button} />}
      title="Add"
      pages={{
        ...(mode && {
          mode: {
            title: modeTitleOf(mode),
            content: (close) => <SettingRows option={mode} onConfigure={onConfigure} close={close} />,
          },
        }),
        ...(mentions && {
          mention: {
            title: MENTION,
            tall: isLong(mentions),
            content: (close) =>
              isLong(mentions) ? (
                <SearchedRows {...closing(mentions, close)} {...MENTION_SEARCH} />
              ) : (
                <ChoiceRows {...closing(mentions, close)} />
              ),
          },
        }),
        ...(searched && {
          offered: {
            title,
            tall: true,
            content: (close) => <SearchedRows {...closing(rows, close)} {...search} />,
          },
        }),
      }}
      onOpen={onOpen}
      finalFocus={() => backTo() ?? true}
    >
      {({ close, go }) => (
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
          {(mode || onLater || mentions || searched) && (
            <div className="flex-none">
              <Actions>
                {mentions && <PageRow name={MENTION} value={undefined} onClick={() => go("mention")} />}
                {searched && <PageRow name={title} value={undefined} onClick={() => go("offered")} />}
                {onLater && (
                  <PageRow
                    name={LATER}
                    value={undefined}
                    onClick={() => {
                      close()
                      onLater()
                    }}
                  />
                )}
                {mode && <PageRow name={modeTitleOf(mode)} value={modeNameOf(mode)} onClick={() => go("mode")} />}
              </Actions>
            </div>
          )}
          {waits ? (
            <Spinner className="mx-auto my-3" />
          ) : (
            !searched &&
            rows.choices.length > 0 && (
              <section className="flex flex-col gap-1.5">
                <h3 className="px-3.5 text-sm text-muted-foreground">{title}</h3>
                <ChoiceRows {...closing(rows, close)} />
              </section>
            )
          )}
        </>
      )}
    </Sheet>
  )
}
