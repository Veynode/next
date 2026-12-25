import { Button, Input } from "@veynode/ui"
import { XIcon } from "lucide-react"
import { useState } from "react"

import type { ChatTakeover } from "../model"

export type TakeoverBarProps = {
  takeover: Pick<ChatTakeover, "task">
  /** Who waits for it ("Claude Code"). */
  agent: string
  /** What the agent sees of it, for a password or a code may be typed there. Default: it may see the screen. */
  sees?: string | undefined
  /** The person gives it back. `done` is their word; the agent still checks. */
  onHandBack: (done: boolean, note: string) => void
}

/**
 * One low line over the screen or the terminal while the person works for the agent: what to do, and giving it back.
 * What does not fit is there at a press. Only what did not work asks for words, in the same line: what is under it
 * keeps its size.
 */
export function TakeoverBar({ takeover, agent, sees = `${agent} may see this screen`, onHandBack }: TakeoverBarProps) {
  const [note, setNote] = useState<string>()
  const [whole, setWhole] = useState(false)
  if (note !== undefined)
    return (
      <section data-slot="takeover-bar" aria-label="You are in control">
        <form
          onSubmit={(event) => {
            event.preventDefault()
            onHandBack(false, note.trim())
          }}
        >
          <Input
            autoFocus
            value={note}
            onChange={(event) => setNote(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Escape") setNote(undefined)
            }}
            aria-label="What went wrong?"
            placeholder="What went wrong? (optional)"
            className="min-w-0 flex-1"
          />
          <Button type="button" variant="ghost" size="icon-sm" aria-label="Cancel" onClick={() => setNote(undefined)}>
            <XIcon />
          </Button>
          <Button type="submit" size="sm">
            Send
          </Button>
        </form>
      </section>
    )
  return (
    <section data-slot="takeover-bar" aria-label="You are in control">
      <div>
        <button type="button" data-slot="takeover-words" aria-expanded={whole} onClick={() => setWhole(!whole)}>
          <b>{takeover.task}</b>
          <span>{sees}</span>
        </button>
        <Button
          variant="ghost"
          size="sm"
          className="text-muted-foreground"
          title="Say what went wrong"
          onClick={() => setNote("")}
        >
          Can&apos;t
        </Button>
        <Button size="sm" onClick={() => onHandBack(true, "")}>
          Done
        </Button>
      </div>
    </section>
  )
}
