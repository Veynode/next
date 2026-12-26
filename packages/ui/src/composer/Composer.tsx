import {
  useRef,
  useState,
  type ClipboardEventHandler,
  type KeyboardEventHandler,
  type ReactElement,
  type ReactNode,
  type RefObject,
} from "react"
import { ArrowUpIcon, PlusIcon, SquareIcon } from "lucide-react"
import { cn } from "cn"

import { useControllableState } from "../lib/use-controllable-state"
import { motion, transitions } from "../motion"
import { enterSends } from "./enter-sends"
import { type Mark, Marks } from "./Marks"
import { useComposerStacked } from "./use-composer-stacked"
import { useShine } from "./use-shine"

export type ComposerProps = {
  placeholder: string
  /** Words it offers while it is empty, in place of `placeholder`: Tab takes them, or the button at their end. */
  suggestion?: string | undefined
  /** Called with the trimmed words when the person sends. The composer then clears itself. */
  /** False: it was not sent, and the words stay. */
  onSend?: ((text: string) => void | false) | undefined
  /** The words, when something besides the person changes them too. */
  value?: string | undefined
  onValueChange?: ((text: string) => void) | undefined
  /** It can be sent as it is. Default: when there are words. */
  canSend?: boolean | undefined
  /**
   * Someone is at work: while there is nothing to send, the send button stops them instead. There is never a second
   * button beside it.
   */
  onStop?: (() => void) | undefined
  /** Hears each key first; `preventDefault` keeps it from the composer. */
  onKeyDown?: KeyboardEventHandler<HTMLTextAreaElement> | undefined
  /** Where the caret is, at each key and wherever it is put. */
  onCaretChange?: ((at: number) => void) | undefined
  onPaste?: ClipboardEventHandler<HTMLTextAreaElement> | undefined
  /** The list the words choose from while it is open: its id, and that of the option Enter would take. */
  list?: { id: string; option: string } | undefined
  /** Files are held over the chat: it shows that they come here when they are dropped. */
  dropping?: boolean | undefined
  /** Gives the + what it opens: the trigger of a menu or a dialog, drawn as this button. Without it there is no +. */
  add?: ((button: ReactElement) => ReactNode) | undefined
  /** The send button wears the Bot's tone. Default Veynode blue. */
  sendColor?: string | undefined
  /** Anything that sits on top of the words inside the capsule (a reply plate, files). */
  top?: ReactNode
  /** The field, for who has to know where the words are. */
  editorRef?: RefObject<HTMLTextAreaElement | null> | undefined
  /** The words that do something when they are sent: they shine (see `Shine`). With the flag `g`, and always the same. */
  shining?: RegExp | undefined
  /** Names in the words that are drawn with an icon (see `Mention`). The same ones for the same words. */
  marks?: Mark[] | undefined
  /** Whether the person types on a keyboard on the screen, asked at each key. Default: never. */
  typesOnScreen?: (() => boolean) | undefined
  className?: string | undefined
}

/**
 * The composer: one capsule, a round + on the left, the words, a round send on the right. When
 * the words no longer fit on one line they take the first row and the buttons drop to a second,
 * keeping the 22px corner. Which shape it takes is up to useComposerStacked; the move between
 * them is Motion's layout animation, 200ms, the form's height and every part together. A line
 * more or less is just there, as the caret and the chat above are.
 * Enter sends, Shift+Enter is a new line; on a keyboard on the screen Enter is a new line and the
 * button sends (enterSends).
 */
export function Composer({
  placeholder,
  suggestion,
  onSend,
  value,
  onValueChange,
  canSend,
  onStop,
  onKeyDown,
  onCaretChange,
  onPaste,
  list,
  dropping,
  add,
  sendColor,
  top,
  editorRef,
  shining,
  marks,
  typesOnScreen = () => false,
  className,
}: ComposerProps) {
  const [text, setText] = useControllableState({ prop: value, defaultProp: "", onChange: onValueChange })
  const [sent, setSent] = useState(0)
  const form = useRef<HTMLFormElement>(null)
  const own = useRef<HTMLTextAreaElement>(null)
  const input = editorRef ?? own
  const stacked = useComposerStacked(input, text)
  useShine(input, text, shining)
  const empty = !(canSend ?? text.trim())
  const offer = text === "" ? suggestion : undefined
  const take = () => {
    if (offer === undefined) return
    setText(offer)
    const field = input.current
    field?.focus()
    // Once the words are in it.
    requestAnimationFrame(() => field?.setSelectionRange(offer.length, offer.length))
  }
  const stops = empty && onStop !== undefined

  // Only another shape is a move. iOS draws the caret where the words will be, so words that glide leave it.
  const morph = { layoutDependency: `${stacked} ${Boolean(top)}`, transition: transitions.morph }

  const send = () => {
    if (empty) return
    if (onSend?.(text.trim()) === false) return
    setText("")
    setSent((n) => n + 1)
    input.current?.focus()
  }

  return (
    // data-field: all of it is kept above the keyboard, the send button too, and this box does not move with the form.
    <div data-slot="composer-frame" data-field="" className={cn("relative", className)}>
      <motion.form
        ref={form}
        layout
        {...morph}
        // Motion keeps the corner round while it scales the form: give it the radius itself.
        style={{ borderRadius: 22 }}
        data-slot="composer"
        data-stacked={stacked || undefined}
        data-dropping={dropping || undefined}
        className="relative flex flex-col justify-end p-1"
        onSubmit={(e) => {
          e.preventDefault()
          send()
        }}
      >
        {top}
        <div
          data-slot="composer-row"
          className={cn(
            "relative grid items-end gap-x-1.5 gap-y-1",
            add ? "grid-cols-[2.25rem_minmax(0,1fr)_auto]" : "grid-cols-[minmax(0,1fr)_auto] pl-2",
          )}
        >
          {add && (
            <motion.div
              layout="position"
              {...morph}
              className={cn("relative z-1", stacked && "col-start-1 row-start-2")}
            >
              {add(
                <button type="button" data-slot="composer-add" aria-label="Add">
                  <PlusIcon className="size-5" />
                </button>,
              )}
            </motion.div>
          )}
          <motion.div
            layout="position"
            {...morph}
            // Stacked, the words have all of the capsule and scroll to its edges, under the buttons as well: their
            // room is the field's own padding (styles/composer.css).
            className={cn(
              "relative isolate min-w-0",
              stacked && "col-span-full row-span-2 row-start-1 -m-1",
              stacked && !add && "-ml-3",
            )}
          >
            <textarea
              ref={input}
              data-slot="composer-editor"
              data-marked={marks?.length ? "" : undefined}
              rows={1}
              enterKeyHint="enter"
              value={text}
              aria-label="Message"
              // The focus stays here, so this is how a screen reader hears what the arrows choose.
              {...(list && {
                "aria-autocomplete": "list",
                "aria-haspopup": "listbox",
                "aria-controls": list.id,
                "aria-activedescendant": list.option,
              })}
              placeholder={offer ?? placeholder}
              data-offers={offer === undefined ? undefined : ""}
              onChange={(e) => {
                setText(e.target.value)
                onCaretChange?.(e.target.selectionEnd)
              }}
              onSelect={(e) => onCaretChange?.(e.currentTarget.selectionEnd)}
              onPaste={onPaste}
              onKeyDown={(e) => {
                onKeyDown?.(e)
                if (offer !== undefined && e.key === "Tab" && !e.shiftKey && !e.defaultPrevented) {
                  e.preventDefault()
                  return take()
                }
                if (e.defaultPrevented || !enterSends(e.nativeEvent, typesOnScreen())) return
                e.preventDefault()
                send()
              }}
              className={cn(
                "block min-h-9 w-full resize-none overflow-y-auto border-0 bg-transparent py-1.5 outline-none",
                stacked && (top ? "rounded-b-[22px]" : "rounded-2xl"),
              )}
            />
            {/* Behind the field, which has to be there when they are first drawn. */}
            {marks && marks.length > 0 && <Marks editor={input} text={text} marks={marks} />}
            {offer !== undefined && (
              <button
                type="button"
                data-slot="composer-take"
                data-stack-keep-keyboard=""
                aria-label={`Write “${offer}”`}
                onMouseDown={(e) => e.preventDefault()}
                onClick={take}
              >
                <span className="pointer-coarse:hidden">Tab</span>
                <span className="hidden pointer-coarse:inline">Use</span>
              </button>
            )}
          </motion.div>
          <motion.div
            layout="position"
            {...morph}
            className={cn(
              "relative z-1 flex items-center",
              add ? "col-start-3" : "col-start-2",
              stacked && "row-start-2",
            )}
            // The words keep the focus, or iOS puts the keyboard away (the attribute is @veynode/keyboard's). Not on the button: once the words
            // are sent it is disabled, and a disabled button hears nothing.
            onMouseDown={(e) => e.preventDefault()}
            data-stack-keep-keyboard=""
          >
            <button
              type={stops ? "button" : "submit"}
              data-slot="composer-send"
              aria-label={stops ? "Stop" : "Send"}
              disabled={empty && !stops}
              onClick={stops ? onStop : undefined}
              style={sendColor ? { background: empty ? undefined : sendColor } : undefined}
            >
              {stops ? (
                <SquareIcon className="size-3.5" fill="currentColor" />
              ) : (
                <ArrowUpIcon key={sent} data-sent={sent > 0 || undefined} className="size-5" strokeWidth={2.4} />
              )}
            </button>
          </motion.div>
        </div>
      </motion.form>
    </div>
  )
}
