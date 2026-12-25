import { useStackState } from "@veynode/navigation/react"
import { Button, Input } from "@veynode/ui"
import { ChevronDownIcon, ChevronUpIcon, XIcon } from "lucide-react"
import { useEffect, useRef } from "react"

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
  /** What it looks through is in a column, and so is what is in the bar. */
  inColumn?: boolean
}

/** Looks for words in what is under it. Where it is, `--find-bar` high. */
export function FindBar({ label, text, onText, found, onStep, onClose, asked, inColumn = false }: FindBarProps) {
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
      className={`h-10 flex-none border-b bg-background max-md:h-12 ${inColumn ? "px-4" : "px-2"}`}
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
      <div className={`flex h-full items-center gap-1 ${inColumn ? "mx-auto max-w-3xl" : ""}`}>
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
          data-filled=""
          className="flex-1 [--control:28px] md:text-xs max-md:[--control:36px]"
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
          onClick={() => onStep(-1)}
        >
          <ChevronUpIcon />
        </Button>
        <Button type="submit" variant="ghost" size="icon-sm" aria-label="Next" title="Next" disabled={!found?.count}>
          <ChevronDownIcon />
        </Button>
        <Button type="button" variant="ghost" size="icon-sm" aria-label="Close" title="Close" onClick={onClose}>
          <XIcon />
        </Button>
      </div>
    </form>
  )
}
