import type { Command, PromptContent, SessionState } from "@veynode/protocol"
import { Spinner, toast } from "@veynode/ui"
import { XIcon } from "lucide-react"
import {
  type ComponentProps,
  use,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from "react"

import { useElsewhere } from "../apps/AppCard"
import { Composer } from "../composer/Composer"
import { AddMenu, type Source } from "./AddMenu"
import { shellIn } from "./asked"
import { AttachedFile } from "./AttachedFile"
import { attach, MOST_BYTES, PICTURE_TYPES, sizeOf, weightOf } from "./attachments"
import type { OnConfigure } from "./choices"
import { askedAfresh, commandsIn, withCommand } from "./commands"
import { ConfigBar, type ConfigBarProps } from "./ConfigBar"
import { apartFrom, erasedAt, farIn, MentionIconContext, mentionsIn, PathIcon } from "./mentions"
import { isPictured, shownOf, unsentId } from "./pictures"
import { CardPicture } from "./PictureTiles"
import { askedAside } from "./prompt-text"
import { getsSmaller } from "./smaller"
import { wordsThatShine } from "./ultracode"
import { haveRead, nothingUnsent, promptOf, replaced, sendAll, type Unsent } from "./unsent"
import { useDroppedFiles } from "./use-dropped-files"
import { useRecall } from "./use-recall"
import { type Mentions, useSuggestions } from "./use-suggestions"

export type AgentComposerProps = {
  /** The agent's name. */
  agent: string
  state: SessionState
  /**
   * Where what is not sent is kept, and how it changes, so that it is still there when the page comes back.
   * The change may come after the page is gone. Default: in the composer, and gone with it.
   */
  unsent?: [Unsent, (change: (now: Unsent) => Unsent) => void] | undefined
  /** Its first prompt starts the session: the words stay until this page goes. Who keeps `unsent` then drops it. */
  first?: boolean | undefined
  /** A turn is running: what is sent waits, in the transcript, until the agent reads it. */
  running?: boolean | undefined
  /** Rejected when it did not arrive: then the words come back. */
  onSend: (prompt: PromptContent[]) => Promise<unknown>
  /**
   * Takes what is asked with `/btw`, which has nothing to do with the turn that runs. Without a question the prompt is
   * empty. Rejected as `onSend`. Without this there is no such command.
   */
  onAside?: ((prompt: PromptContent[]) => Promise<unknown>) | undefined
  /**
   * Takes `/clear`, with the words behind it: a session cannot lose its context, so another one has to begin. Without
   * this the agent gets it.
   */
  onAfresh?: ((words: string) => void) | undefined
  /**
   * Runs what is written after a `!` in the chat's folder, and gives the agent what it printed. Done when it is over,
   * rejected as `onSend`. `onStop` ends it too. Without this the agent gets the words.
   */
  onShell?: ((command: string) => Promise<unknown>) | undefined
  /** What was asked before, the newest at the end, for the arrows: asked for anew each time they begin. */
  onRecall?: (() => Promise<string[]>) | undefined
  /** What can be named with an @. */
  mentions?: Mentions | undefined
  /** Asks when to send what is in the composer. */
  onLater?: (() => void) | undefined
  /** Only stops: what waits stays. */
  onStop?: (() => void) | undefined
  /** Has the agent read at once what waits, and stops the turn for it. */
  onSendNow?: (() => void) | undefined
  /** Escape: what is written here has another place, which the person leaves. */
  onLeave?: (() => void) | undefined
  /** Takes back what waits. */
  onTakeBack?: (() => void) | undefined
  onConfigure: OnConfigure
  /** The agent should not hear what this App says. */
  onForget?: ((appId: string) => void) | undefined
  /** Shows the files of the chat's folder, for the person to choose what goes along. */
  onFolder?: (() => void) | undefined
  /** Without it nothing is known of what fills the context: no prompt was sent yet. */
  context?: ConfigBarProps["context"] | undefined
  /** At the end of the line under it, before how full the context is: such as what chooses another agent. */
  end?: ReactNode
  /** A picture that is not sent was pressed, by its id in `unsentPicturesOf`. */
  onPicture?: ((id: string) => void) | undefined
}

const notKnown = { details: null }
const ASIDE: Command = { name: "btw", description: "Ask in a side chat, without disturbing the work" }
const AFRESH: Command = { name: "clear", description: "Start afresh in a new chat, and keep this one" }

/** The composer of an agent's session: files and skills behind the +, its commands after a slash, its settings. */
export function AgentComposer({
  agent,
  state,
  unsent,
  first = false,
  running = false,
  onSend,
  onAside,
  onAfresh,
  onShell,
  onRecall,
  mentions,
  onLater,
  onStop,
  onSendNow,
  onLeave,
  onTakeBack,
  onConfigure,
  onForget,
  onFolder,
  context = notKnown,
  end,
  onPicture,
}: AgentComposerProps) {
  const own = useState(nothingUnsent)
  const [{ text, attached, named = [], starting, reading }, change] = unsent ?? own
  /** What the words ask on the side, if they do. */
  const asideIn = (words: string) => (onAside ? askedAside(words) : undefined)
  const nameable = mentions ? [...mentions.offered, ...mentions.chats, ...mentions.apps] : []
  // A side chat has nothing of the other computers.
  const isNear = ({ far }: { far?: unknown }) => far === undefined
  const isAside = asideIn(text) !== undefined
  const offered = isAside ? nameable.filter(isNear) : nameable
  const setText = (words: string) =>
    change((now) => (now.starting ? now : { ...now, text: words, named: farIn(words, nameable, now.named) }))
  const box = useRef<HTMLDivElement>(null)
  const picker = useRef<HTMLInputElement>(null)
  const hasAside = onAside !== undefined
  const hasAfresh = onAfresh !== undefined
  const commands = useMemo(() => {
    const own = hasAside ? [ASIDE, ...state.commands.filter(({ name }) => name !== ASIDE.name)] : state.commands
    return hasAfresh && !own.some(({ name }) => name === AFRESH.name) ? [...own, AFRESH] : own
  }, [hasAside, hasAfresh, state.commands])
  const [caret, setCaret] = useState(0)
  /** Where it goes once the field has the words that were put there. */
  const nextCaret = useRef<number>(undefined)
  const field = () => box.current?.querySelector("textarea")
  useLayoutEffect(() => {
    const at = nextCaret.current
    const editor = field()
    if (at === undefined || !editor) return
    nextCaret.current = undefined
    editor.setSelectionRange(at, at)
    // The browser only brings the caret into view for a key.
    if (at === editor.value.length) editor.scrollTop = editor.scrollHeight
  })
  const put = (words: string, at: number) => {
    if (starting) return
    setText(words)
    setCaret(at)
    nextCaret.current = at
  }
  const replace = (from: number, to: number, words: string) =>
    put(text.slice(0, from) + words + text.slice(to), from + words.length)
  const menu = useSuggestions({
    ...{ text, caret, commands, named: state.commands, onTake: replace },
    mentions: mentions && {
      ...mentions,
      ...(isAside && { offered: mentions.offered.filter(isNear), apps: mentions.apps.filter(isNear) }),
    },
  })
  const iconOf = use(MentionIconContext)
  // Its tab was closed, or its computer is away.
  const noted = named.map((far) => ({ name: far.name, icon: iconOf(far, 20), far }))
  const found = mentionsIn(text, [...nameable, ...noted]).filter(({ known }) => !isAside || !known || isNear(known))
  const inWords = apartFrom(found, commandsIn(text, commands, state.commands))
  const names = found.map(({ from, to, known: one, path }) => ({
    ...{ from, to },
    icon: one ? one.icon : <PathIcon path={path} size={20} />,
  }))
  const marks: ComponentProps<typeof Composer>["marks"] = [...names, ...inWords]
  const elsewhere = useElsewhere()
  const recall = useRecall(onRecall, (words) => {
    menu.close(words)
    put(words, words.length)
  })
  /** From the menu of the +: where the caret was. */
  const mention = (name: string) => {
    const { selectionStart = text.length, selectionEnd = text.length } = field() ?? {}
    const gap = /\S$/.test(text.slice(0, selectionStart)) ? " " : ""
    // The sign alone opens the list.
    replace(selectionStart, selectionEnd, `${gap}@${name && `${name} `}`)
  }
  /** Those of the person's commands that run now. */
  const [shells, setShells] = useState<{ command: string }[]>([])
  const shell = onShell && shellIn(text)

  const afreshIn = (words: string) => (onAfresh ? askedAfresh(words, state.commands) : undefined)
  /** Not for the turn that runs, nor for a later one. */
  const isApart = asideIn(text) !== undefined || afreshIn(text) !== undefined || shell !== undefined

  const tooMuch = () =>
    void toast.error("Too much for one message", {
      sticker: "doc",
      detail: `It takes up to ${sizeOf(MOST_BYTES)} of files`,
    })

  const add = async (files: File[]) => {
    // It would not go with the words that are on their way, and be gone with them.
    if (starting) return
    let bytes = weightOf(attached)
    // Before they are read: one may be larger than the memory. How much a photo is, is known once it was made smaller.
    if (files.reduce((sum, file) => sum + (getsSmaller(file) ? 0 : file.size), bytes) > MOST_BYTES) return tooMuch()
    const all = files.map((file) => {
      const { promise: givenUp, resolve } = Promise.withResolvers<undefined>()
      return { file, givenUp, one: { name: file.name, giveUp: () => resolve(undefined) } }
    })
    change((now) => ({ ...now, reading: [...now.reading, ...all.map(({ one }) => one)] }))
    let isBroken = false
    // One by one, as a phone has no room for ten photos at once, and each is there as soon as it can be.
    for (const { file, givenUp, one } of all) {
      const read = await Promise.race([givenUp, attach(file)]).catch(() => {
        isBroken = true
      })
      bytes += weightOf(read ?? [])
      if (bytes > MOST_BYTES) {
        change((now) => all.reduce((left, { one: other }) => haveRead(left, other), now))
        return tooMuch()
      }
      change((now) => haveRead(now, one, read ?? []))
    }
    if (isBroken) toast.error("A file could not be read", { sticker: "doc" })
  }

  /** Within the press, or the browser does not open what the system has for it. */
  const choose = (source: Source) => {
    if (source === "folder") return onFolder?.()
    const input = picker.current!
    const camera = source === "camera"
    input.accept = camera ? "image/*" : source === "photos" ? PICTURE_TYPES.join() : ""
    input.multiple = !camera
    input.toggleAttribute("capture", camera)
    input.click()
  }

  const dropping = useDroppedFiles(box, (files) => {
    void add(files)
    // What is said about them comes next.
    box.current?.querySelector("textarea")?.focus()
  })

  const send = async (words: string) => {
    const afresh = afreshIn(words)
    if (afresh !== undefined) {
      // Files stay: they were for this chat.
      setText("")
      return onAfresh?.(afresh)
    }
    const command = shellIn(words)
    if (onShell && command !== undefined) {
      const one = { command }
      setShells((now) => [...now, one])
      setText("")
      try {
        await onShell(command)
      } catch (error) {
        change((now) => ({ ...now, text: [words, now.text].filter(Boolean).join("\n") }))
        toast.error(error instanceof Error ? error.message : String(error))
      }
      return setShells((now) => now.filter((other) => other !== one))
    }
    const aside = asideIn(words)
    const to = aside === undefined || !onAside ? onSend : onAside
    const sent = { attached, named: farIn(words, nameable, named) }
    const prompt = promptOf({ ...sent, text: aside ?? words })
    try {
      if (!first) return await sendAll(change, { ...sent, text: words }, () => to(prompt))
      change((now) => ({ ...now, starting: true }))
      await to(prompt)
    } catch (error) {
      if (first) change((now) => ({ ...now, starting: false }))
      toast.error(error instanceof Error ? error.message : String(error))
    }
  }

  // What is still being read would stay behind.
  const canSend =
    shell === undefined ? reading.length === 0 && (text.trim() !== "" || attached.length > 0) : shell !== ""
  const waits = state.queue.length > 0
  const canStop = running || shells.length > 0

  /**
   * The keys of Claude Code: up takes back what waits, or else brings back what was asked before; Escape stops, Enter with
   * Ctrl sends at once, also what waits. Ctrl+J is a new line, as is Enter after a backslash.
   */
  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    const { key, nativeEvent } = event
    // 229: a key for the input method, which Safari reports when it has ended.
    if (nativeEvent.isComposing || nativeEvent.keyCode === 229) return
    menu.onKeyDown(event)
    if (event.defaultPrevented) return
    const withControl = event.ctrlKey || event.metaKey
    const { selectionStart: from, selectionEnd: to } = event.currentTarget
    const erased = shell === undefined && !withControl && from === to ? erasedAt(marks, from, key) : undefined
    if (erased) {
      event.preventDefault()
      event.currentTarget.setSelectionRange(erased.from, erased.to)
      // The only way to change a field that the browser can undo.
      document.execCommand("delete")
      return
    }
    if (key === "ArrowUp" || key === "ArrowDown") {
      const takesBack = key === "ArrowUp" && waits && !withControl && !event.shiftKey && !event.altKey
      if (!takesBack || !isAtTop(event.currentTarget)) return recall(event)
      onTakeBack?.()
    } else if (key === "j" && event.ctrlKey && !event.metaKey) replace(from, to, "\n")
    else if (key === "Enter" && !withControl && !event.shiftKey && from === to && text[from - 1] === "\\")
      replace(from - 1, to, "\n")
    else if (key === "Escape" && onLeave) onLeave()
    else if (key === "Escape" && canStop) onStop?.()
    else if (key === "Enter" && withControl && (running ? waits || canSend : waits && !canSend)) {
      // Both in one go: the turn that is stopped is the one that runs now.
      if (canSend) void send(text.trim())
      if (!isApart) onSendNow?.()
    } else return
    event.preventDefault()
  }

  return (
    <div ref={box} className="mx-auto w-full max-w-3xl">
      <div className="relative" data-shell={shell === undefined ? undefined : ""}>
        {menu.list}
        <Composer
          placeholder={`Ask ${agent}`}
          // While it works it has not heard the answer to what it would ask.
          suggestion={running || starting || attached.length > 0 ? undefined : (state.suggestion ?? undefined)}
          value={text}
          onValueChange={setText}
          shining={wordsThatShine(state.config)}
          marks={shell === undefined ? marks : undefined}
          canSend={canSend}
          onSend={(words) => {
            if (starting) return false
            // Several that did not arrive have come back as one.
            if (weightOf(attached) > MOST_BYTES) {
              tooMuch()
              return false
            }
            void send(words)
          }}
          // Not while the person waits for a file to send it: Send would be Stop under their finger.
          onStop={canStop && reading.length === 0 ? onStop : undefined}
          onKeyDown={onKeyDown}
          onCaretChange={setCaret}
          list={menu.open}
          dropping={dropping}
          onPaste={(event) => {
            const files = [...event.clipboardData.files]
            if (files.length === 0) return
            event.preventDefault()
            void add(files)
          }}
          add={(button) => (
            <AddMenu
              button={button}
              hasFolder={onFolder !== undefined}
              onSource={choose}
              onLater={canSend && !isApart ? onLater : undefined}
              config={state.config}
              onConfigure={onConfigure}
              commands={state.commands}
              starting={state.starting}
              text={text}
              onCommand={(name) => setText(withCommand(text, name, commands))}
              mentions={mentions && offered}
              onMention={mention}
              editor={field}
            />
          )}
          top={
            attached.length + state.notes.length + reading.length + shells.length > 0 && (
              // 8px from the capsule's edge, so a corner of 14px runs along its 22px.
              <div className="flex flex-wrap gap-2 p-1 pb-2">
                {shells.map(({ command }, i) => (
                  <AttachedFile
                    key={i}
                    name={command}
                    detail="Running"
                    sticker="terminal"
                    className="h-14 max-w-56 rounded-lg border pr-3 pl-2.5"
                  />
                ))}
                {state.notes.map(({ appId, title, server }) => (
                  <div key={appId} className="relative max-w-full min-w-0">
                    <AttachedFile
                      app={server}
                      name={title}
                      detail={elsewhere(server) && `App on ${elsewhere(server)}`}
                      className="h-14 max-w-56 rounded-lg border pr-6 pl-2.5"
                    />
                    <button
                      type="button"
                      data-slot="composer-remove"
                      aria-label={`Leave out ${title}`}
                      // Whoever is writing goes on.
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={() => onForget?.(appId)}
                    >
                      <XIcon className="size-3" />
                    </button>
                  </div>
                ))}
                {attached.map((one, i) => (
                  <div key={i} data-attached={i} className="relative max-w-full min-w-0">
                    {one.content.type === "image" ? (
                      <button
                        type="button"
                        data-picture={unsentId(i)}
                        aria-label={`Open ${one.name}`}
                        className="block rounded-lg outline-none"
                        onClick={() => onPicture?.(unsentId(i))}
                      >
                        <img
                          src={shownOf(one.content).src}
                          alt={one.name}
                          // Dragged and let go, it would be there twice.
                          draggable={false}
                          className="block size-14 rounded-lg border object-cover"
                        />
                      </button>
                    ) : one.pictures?.[0] ? (
                      <div data-slot="composer-pictured">
                        <CardPicture id={unsentId(i)} image={one.pictures[0]} onOpen={onPicture} />
                        <AttachedFile
                          name={one.name}
                          detail={reading.some(({ to }) => to === one) ? "Reading its text…" : one.detail}
                          sticker={null}
                          className="pr-6 pl-2.5"
                        />
                      </div>
                    ) : (
                      <FileCard
                        onOpen={isPictured(one) && onPicture ? () => onPicture(unsentId(i)) : undefined}
                        name={one.name}
                        {...(one.content.type === "path" ? { path: one.content.path } : { size: one.size })}
                        detail={one.detail}
                        sticker={one.sticker}
                        className="h-14 max-w-56 rounded-lg border pr-6 pl-2.5"
                      />
                    )}
                    <button
                      type="button"
                      data-slot="composer-remove"
                      aria-label={`Remove ${one.name}`}
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={() => change((now) => replaced(now, one))}
                    >
                      <XIcon className="size-3" />
                    </button>
                  </div>
                ))}
                {reading.map((one, i) =>
                  one.to ? null : (
                    <div key={i} className="relative grid size-14 place-items-center rounded-lg border bg-muted">
                      <Spinner aria-label={`Reading ${one.name}`} />
                      <button
                        type="button"
                        data-slot="composer-remove"
                        aria-label={`Leave out ${one.name}`}
                        onMouseDown={(event) => event.preventDefault()}
                        onClick={() => {
                          one.giveUp()
                          change((now) => haveRead(now, one))
                        }}
                      >
                        <XIcon className="size-3" />
                      </button>
                    </div>
                  ),
                )}
              </div>
            )
          }
        />
      </div>
      <input
        ref={picker}
        type="file"
        hidden
        onChange={({ target }) => {
          void add([...(target.files ?? [])])
          target.value = ""
        }}
      />
      <ConfigBar state={state} onConfigure={onConfigure} context={context} end={end} />
    </div>
  )
}

/** Whether the caret can go no further up: it is before the words, or they are one line. */
function isAtTop(field: HTMLTextAreaElement): boolean {
  if (field.selectionStart !== field.selectionEnd) return false
  const { lineHeight, paddingTop, paddingBottom } = getComputedStyle(field)
  const [line = 0, above = 0, below = 0] = [lineHeight, paddingTop, paddingBottom].map(Number.parseFloat)
  return field.selectionStart === 0 || field.scrollHeight - above - below < 2 * line
}

/** A file that goes along. A press opens it where it is a picture. */
function FileCard({ onOpen, ...file }: ComponentProps<typeof AttachedFile> & { onOpen: (() => void) | undefined }) {
  if (!onOpen) return <AttachedFile {...file} />
  return (
    <button
      type="button"
      aria-label={`Open ${file.name}`}
      className="block max-w-full rounded-lg text-left outline-none"
      onClick={onOpen}
    >
      <AttachedFile {...file} />
    </button>
  )
}
