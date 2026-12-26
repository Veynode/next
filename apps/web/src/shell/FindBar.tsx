import { useStackState } from "@veynode/navigation/react"
import { Button, Input } from "@veynode/ui"
import { ChevronDownIcon, ChevronUpIcon, XIcon } from "lucide-react"
import { type MouseEvent, useEffect, useRef } from "react"

/** `at`: which of them is shown, from 1. `more`: there are more than are counted. */
type FoundPlaces = { count: number; at: number; more?: boolean | undefined }

type FindBarProps = {
  /** Where it looks: "Find in page". */
  label: string
  text: string
  onText: (text: string) => void
  /** Undefined while nothing is looked for, or nobody knows yet. */
  found: FoundPlaces | undefined
  /** To the next one, or the one before. */
  onStep: (by: 1 | -1) => void
  onClose: () => void
  /** With each other number the field takes the keys. Without one it leaves them where they are. */
  asked: number | undefined
  /** In the place of a composer, or `float`ing over what it looks in. Else it is a row over that. */
  look?: "composer" | "float" | undefined
  /** `onClose` gives the focus to another field, and the keyboard of a phone stays for that. */
  passesFocus?: boolean
}

/** The keyboard of a phone stays, and with it the bar under the finger. */
const keepFocus = (event: MouseEvent) => event.preventDefault()

const LOOKS = {
  row: "h-10 flex-none border-b bg-background px-2 max-md:h-12",
  composer: "h-11 rounded-(--corner-card) bg-(--raised) pr-1.5 pl-1 shadow-(--shadow-rest)",
  float: "h-10 rounded-(--corner-panel) bg-popover pr-1.5 pl-1 shadow-(--shadow-float) max-md:h-12",
}

/** Looks for words in what is under it, or over it in the place of a composer. */
export function FindBar(props: FindBarProps) {
  const { label, text, onText, found, onStep, onClose, asked, look, passesFocus = false } = props
  const field = useRef<HTMLInputElement>(null)
  const isCovered = useStackState().overlays.length > 0
  const taken = useRef<number>(undefined)
  useEffect(() => {
    if (asked === undefined || taken.current === asked) return
    // From a dialog it is asked for before that has gone, which then gives the focus back to where it was.
    if (!isCovered) taken.current = asked
    field.current?.focus({ preventScroll: true })
    field.current?.select()
  }, [asked, isCovered])
  const none = found?.count === 0
  return (
    <form
      role="search"
      data-slot="find-bar"
      className={LOOKS[look ?? "row"]}
      onSubmit={(e) => {
        e.preventDefault()
        onStep(1)
      }}
      onKeyDown={(e) => {
        // Escape may only end the word of an input method.
        if (e.key !== "Escape" || e.nativeEvent.isComposing || e.keyCode === 229) return
        e.preventDefault()
        onClose()
      }}
    >
      <div className="flex h-full items-center gap-1">
        <Input
          ref={field}
          type="text"
          enterKeyHint="search"
          autoCapitalize="none"
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          aria-label={label}
          placeholder={label}
          // What floats is the field itself: another box in it would have corners of its own.
          {...(look ? { "data-bare": "" } : { "data-filled": "" })}
          className={
            look
              ? `flex-1 border-0 bg-transparent [--control:36px] ${look === "float" ? "md:text-sm" : "md:text-[15px]"}`
              : "flex-1 [--control:28px] md:text-xs max-md:[--control:36px]"
          }
          value={text}
          onChange={(e) => onText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== "Enter" || !e.shiftKey || e.defaultPrevented) return
            e.preventDefault()
            onStep(-1)
          }}
        />
        <span role="status" className="min-w-14 px-1 text-center text-xs text-muted-foreground tabular-nums">
          {none ? "None" : found && `${found.at} of ${found.count}${found.more ? "+" : ""}`}
        </span>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label="The one before"
          title="The one before"
          disabled={!found?.count}
          onMouseDown={keepFocus}
          onClick={() => onStep(-1)}
        >
          <ChevronUpIcon />
        </Button>
        <Button
          type="submit"
          variant="ghost"
          size="icon-sm"
          aria-label="Next"
          title="Next"
          disabled={!found?.count}
          onMouseDown={keepFocus}
        >
          <ChevronDownIcon />
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label="Close"
          title="Close"
          onMouseDown={passesFocus ? keepFocus : undefined}
          onClick={onClose}
        >
          <XIcon />
        </Button>
      </div>
    </form>
  )
}
