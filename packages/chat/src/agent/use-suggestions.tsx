import type { Command, FarMention } from "@veynode/protocol"
import { fileSticker, Sticker, useChoice } from "@veynode/ui"
import { cn } from "cn"
import { type KeyboardEvent, type ReactNode, useEffect, useState } from "react"

import { askedAt, pathMention } from "./asked"

/** Something besides files that can be named with an @: an App, a tab. `far`: it is on another computer. */
export type Mention = { name: string; detail: string; icon: ReactNode; far?: FarMention | undefined }
export type Mentions = {
  offered: Mention[]
  /** The other chats, the last used first. There can be many: only a few are shown until there are words. */
  chats: Mention[]
  /** The apps of the computer, those that are open first. The same is true of them. */
  apps: Mention[]
  /** The files and folders for the words that `onSearch` was told last. A folder ends with a slash. */
  paths: string[]
  /** What is written after the @. Undefined: nobody asks any more. */
  onSearch: (words: string | undefined) => void
}

/** Of the chats, and of the apps. */
const FEW = 3
const MOST = 8

/** `text`: what stands in the words when it is taken. */
type Suggestion = { id: string; name: string; detail?: string | undefined; icon?: ReactNode; text: string }

const commandRow = ({ name, description }: Command): Suggestion => ({
  id: `/${name}`,
  name: `/${name}`,
  detail: description,
  text: `/${name}`,
})
const mentionRow = ({ name, detail, icon }: Mention): Suggestion => ({
  id: `@${name}`,
  name,
  detail,
  icon,
  text: `@${name}`,
})
function pathRow(path: string): Suggestion {
  const [, folder = "", name = path] = /^(.*\/)?([^/]+\/?)$/.exec(path) ?? []
  const icon = <Sticker kind={path.endsWith("/") ? "folder" : fileSticker(name)} size={20} />
  return { id: `@/${path}`, name, detail: folder, icon, text: pathMention(path) }
}

/** As it is compared: macOS may keep a letter and its accent apart. */
const plain = (text: string) => text.normalize("NFC").toLowerCase()

type Options = {
  text: string
  caret: number
  /** All there are at the start of the words, and those of them that the agent knows by name elsewhere. */
  commands: Command[]
  named: Command[]
  mentions: Mentions | undefined
  /** Puts it in the place of what is between the two. */
  onTake: (from: number, to: number, words: string) => void
}

/** What a name that is being written could be: arrows move, Enter and Tab take, Escape closes. */
export function useSuggestions({ text, caret, commands, named, mentions, onTake }: Options) {
  const [closed, setClosed] = useState<string>()
  const asked = closed === text ? undefined : askedAt(text, caret)
  const words = asked?.words
  const wanted = asked?.sign === "@" ? words : undefined
  const onSearch = mentions?.onSearch
  useEffect(() => onSearch?.(wanted), [onSearch, wanted])

  const typed = plain(words ?? "")
  const has = (name: string) => plain(name).includes(typed)
  /** Those that begin with the words are before those that only have them. */
  const best = <T extends { name: string }>(all: T[]) => {
    const begins = ({ name }: T) => plain(name).startsWith(typed)
    return all.filter(({ name }) => has(name)).toSorted((a, b) => Number(begins(b)) - Number(begins(a)))
  }
  const found: Suggestion[] = !asked
    ? []
    : asked.sign === "/"
      ? best(asked.first ? commands : named).map(commandRow)
      : [
          ...best(mentions?.offered ?? []).map(mentionRow),
          ...best(mentions?.chats ?? [])
            .slice(0, words ? MOST : FEW)
            .map((chat) => ({ ...mentionRow(chat), id: `@chat ${chat.name}` })),
          ...best(mentions?.apps ?? [])
            .slice(0, words ? MOST : FEW)
            .map((app) => ({ ...mentionRow(app), id: `@app ${app.name}` })),
          // They may still be those for the letters before.
          ...(mentions?.paths ?? []).filter(has).map(pathRow),
        ]
  const { chosen: at, choose, step, listId: id, optionId } = useChoice(found.map((one) => one.id))
  const chosen = found.find((one) => one.id === at)
  const take = (one: Suggestion) => {
    if (!asked) return
    // Behind the space, also one that is there: the name is over then.
    onTake(asked.from, text[asked.to] === " " ? asked.to + 1 : asked.to, `${one.text} `)
    choose(undefined)
  }

  const onKeyDown = (event: KeyboardEvent) => {
    if (!chosen || !asked) return
    const isWhole = chosen.text.toLowerCase() === asked.sign + asked.words
    if (step(event) !== undefined) return
    if (event.key === "Escape") setClosed(text)
    // A name written out is sent as it is.
    else if (event.key === "Tab" || (event.key === "Enter" && !event.shiftKey && !isWhole)) take(chosen)
    else return
    event.preventDefault()
  }

  const list = found.length > 0 && (
    // A tap in it, or a drag, is not one that puts the keyboard away.
    <ul
      data-slot="command-menu"
      data-stack-keep-keyboard=""
      role="listbox"
      aria-label={asked?.sign === "@" ? "Mentions" : "Commands"}
      id={id}
    >
      {found.map((one) => (
        <li
          key={one.id}
          id={optionId(one.id)}
          role="option"
          aria-selected={one === chosen}
          ref={one === chosen ? (row) => row?.scrollIntoView({ block: "nearest" }) : undefined}
          className={cn(
            "flex gap-2 rounded-xl px-2 py-1.5 text-sm",
            one.icon ? "items-center" : "items-baseline",
            one === chosen && "bg-accent",
          )}
          onPointerMove={() => choose(one.id)}
          // Before the words lose the focus.
          onMouseDown={(event) => {
            event.preventDefault()
            take(one)
          }}
        >
          {one.icon}
          <span className="max-w-full flex-none truncate font-medium">{one.name}</span>
          <span className="min-w-0 truncate text-sm text-muted-foreground">{one.detail}</span>
        </li>
      ))}
    </ul>
  )
  return {
    list,
    onKeyDown,
    open: chosen && { id, option: optionId(chosen.id) },
    /** Words that were not typed ask for nothing. */
    close: setClosed,
  }
}
