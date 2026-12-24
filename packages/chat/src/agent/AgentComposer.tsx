import type { AvailableCommand, PromptContent, SessionState } from "@veynode/protocol"
import { Spinner, toast } from "@veynode/ui"
import { cn } from "cn"
import { XIcon } from "lucide-react"
import { useId, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react"

import { Composer } from "../composer/Composer"
import { AddMenu, type Source } from "./AddMenu"
import { AttachedFile } from "./AttachedFile"
import { attach, MOST_BYTES, PICTURE_TYPES, sizeOf, weightOf } from "./attachments"
import type { OnConfigure } from "./choices"
import { askedAfresh, withCommand } from "./commands"
import { ConfigBar, type ConfigBarProps } from "./ConfigBar"
import { shownOf, unsentId } from "./pictures"
import { askedAside } from "./prompt-text"
import { getsSmaller } from "./smaller"
import { wordsThatShine } from "./ultracode"
import { haveRead, nothingUnsent, promptOf, sendAll, type Unsent } from "./unsent"
import { useDroppedFiles } from "./use-dropped-files"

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
  /** Asks when to send what is in the composer. */
  onLater?: (() => void) | undefined
  onStop?: (() => void) | undefined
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
const ASIDE: AvailableCommand = { name: "btw", description: "Ask in a side chat, without disturbing the work" }
const AFRESH: AvailableCommand = { name: "clear", description: "Start afresh in a new chat, and keep this one" }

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
  onLater,
  onStop,
  onTakeBack,
  onConfigure,
  onForget,
  onFolder,
  context = notKnown,
  end,
  onPicture,
}: AgentComposerProps) {
  const own = useState(nothingUnsent)
  const [{ text, attached, starting, reading }, change] = unsent ?? own
  const setText = (words: string) => change((now) => (now.starting ? now : { ...now, text: words }))
  const box = useRef<HTMLDivElement>(null)
  const picker = useRef<HTMLInputElement>(null)
  const hasAside = onAside !== undefined
  const hasAfresh = onAfresh !== undefined
  const commands = useMemo(() => {
    const own = hasAside ? [ASIDE, ...state.commands.filter(({ name }) => name !== ASIDE.name)] : state.commands
    return hasAfresh && !own.some(({ name }) => name === AFRESH.name) ? [...own, AFRESH] : own
  }, [hasAside, hasAfresh, state.commands])
  const menu = useCommandMenu(commands, text, setText)
  /** What the words ask on the side, if they do. */
  const asideIn = (words: string) => (onAside ? askedAside(words) : undefined)

  const afreshIn = (words: string) => (onAfresh ? askedAfresh(words, state.commands) : undefined)
  /** Not for the turn that runs, nor for a later one. */
  const isApart = asideIn(text) !== undefined || afreshIn(text) !== undefined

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
    const aside = asideIn(words)
    const to = aside === undefined || !onAside ? onSend : onAside
    const prompt = promptOf({ text: aside ?? words, attached })
    try {
      if (!first) return await sendAll(change, { text: words, attached }, () => to(prompt))
      change((now) => ({ ...now, starting: true }))
      await to(prompt)
    } catch (error) {
      if (first) change((now) => ({ ...now, starting: false }))
      toast.error(error instanceof Error ? error.message : String(error))
    }
  }

  // What is still being read would stay behind.
  const canSend = reading.length === 0 && (text.trim() !== "" || attached.length > 0)
  const waits = state.queue.length > 0

  /** The keys of Claude Code: up takes back what waits, Escape stops, Enter with Ctrl stops and sends at once. */
  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    const { key, nativeEvent } = event
    // 229: a key for the input method, which Safari reports when it has ended.
    if (nativeEvent.isComposing || nativeEvent.keyCode === 229) return
    menu.onKeyDown(event)
    if (event.defaultPrevented) return
    const withControl = event.ctrlKey || event.metaKey
    if (key === "ArrowUp" && !withControl && !event.shiftKey && !event.altKey) {
      if (!waits || !isAtTop(event.currentTarget)) return
      onTakeBack?.()
    } else if (key === "Escape" && running) onStop?.()
    else if (key === "Enter" && withControl && running && (waits || canSend)) {
      // Both in one go: the turn that is stopped is the one that runs now.
      if (canSend) void send(text.trim())
      if (!isApart) onStop?.()
    } else return
    event.preventDefault()
  }

  return (
    <div ref={box} className="mx-auto w-full max-w-3xl">
      <div className="relative">
        {menu.list}
        <Composer
          placeholder={`Ask ${agent}`}
          value={text}
          onValueChange={setText}
          shining={wordsThatShine(state.config)}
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
          onStop={running && reading.length === 0 ? onStop : undefined}
          onKeyDown={onKeyDown}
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
              later={onLater && { onOpen: onLater, disabled: !canSend || isApart }}
              config={state.config}
              onConfigure={onConfigure}
              commands={state.commands}
              starting={state.starting}
              text={text}
              onCommand={(name) => setText(withCommand(text, name, commands))}
              editor={() => box.current?.querySelector("textarea")}
            />
          )}
          top={
            attached.length + state.notes.length + reading.length > 0 && (
              // 8px from the capsule's edge, so a corner of 14px runs along its 22px.
              <div className="flex flex-wrap gap-2 p-1 pb-2">
                {state.notes.map(({ appId, title, server = title }) => (
                  <div key={appId} className="relative max-w-full min-w-0">
                    <AttachedFile app={server} name={title} className="h-14 max-w-56 rounded-lg border pr-6 pl-2.5" />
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
                  <div key={i} className="relative max-w-full min-w-0">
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
                    ) : (
                      <AttachedFile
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
                      onClick={() =>
                        change((now) => ({ ...now, attached: now.attached.filter((other) => other !== one) }))
                      }
                    >
                      <XIcon className="size-3" />
                    </button>
                  </div>
                ))}
                {reading.map((one, i) => (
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
                ))}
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

/** The agent's commands while the words are a slash and the start of a name: arrows move, Enter and Tab take. */
function useCommandMenu(commands: AvailableCommand[], text: string, setText: (text: string) => void) {
  const id = useId()
  const [at, setAt] = useState(0)
  const [closed, setClosed] = useState<string>()
  const typed = /^\/(\S*)$/.exec(text)?.[1]?.toLowerCase()
  const found =
    typed === undefined || closed === text ? [] : commands.filter(({ name }) => name.toLowerCase().includes(typed))
  const current = Math.min(at, found.length - 1)
  // By the command and not its place: another one in the same place has to be told too.
  const optionId = (command: AvailableCommand) => `${id}-${commands.indexOf(command)}`
  const chosen = found[current]
  const take = (command: AvailableCommand) => {
    setText(`/${command.name} `)
    setAt(0)
  }

  const onKeyDown = (event: KeyboardEvent) => {
    if (!chosen) return
    if (event.key === "ArrowDown") setAt((current + 1) % found.length)
    else if (event.key === "ArrowUp") setAt((current + found.length - 1) % found.length)
    else if (event.key === "Escape") setClosed(text)
    // A name written out is sent as it is.
    else if (event.key === "Tab" || (event.key === "Enter" && !event.shiftKey && chosen.name !== typed)) take(chosen)
    else return
    event.preventDefault()
  }

  const list = found.length > 0 && (
    // A tap in it, or a drag, is not one that puts the keyboard away.
    <ul data-slot="command-menu" data-stack-keep-keyboard="" role="listbox" aria-label="Commands" id={id}>
      {found.map((command, i) => (
        <li
          key={command.name}
          id={optionId(command)}
          role="option"
          aria-selected={i === current}
          ref={i === current ? (row) => row?.scrollIntoView({ block: "nearest" }) : undefined}
          className={cn("flex items-baseline gap-2 rounded-xl px-2 py-1.5 text-sm", i === current && "bg-accent")}
          onPointerMove={() => setAt(i)}
          // Before the words lose the focus.
          onMouseDown={(event) => {
            event.preventDefault()
            take(command)
          }}
        >
          <span className="max-w-full flex-none truncate font-medium">/{command.name}</span>
          <span className="min-w-0 truncate text-sm text-muted-foreground">{command.description}</span>
        </li>
      ))}
    </ul>
  )
  return { list, onKeyDown, open: chosen && { id, option: optionId(chosen) } }
}
