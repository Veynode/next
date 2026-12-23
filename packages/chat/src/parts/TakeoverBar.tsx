import { useState } from "react"
import { Button, Input } from "@veynode/ui"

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
 * Beside the screen or the terminal while the person works for the agent: what to do, and giving it back. Only what
 * did not work asks for words.
 */
export function TakeoverBar({ takeover, agent, sees = `${agent} may see this screen`, onHandBack }: TakeoverBarProps) {
  const [note, setNote] = useState<string>()
  return (
    <section data-slot="takeover-bar" aria-label="You are in control">
      <div className="flex min-w-52 flex-1 flex-col gap-0.5">
        <h3 className="text-sm font-semibold">{takeover.task}</h3>
        <p className="text-sm text-muted-foreground">{sees}</p>
      </div>
      {note === undefined ? (
        <div className="flex gap-2 max-sm:w-full sm:ml-auto">
          <Button variant="outline" className="max-sm:flex-1" onClick={() => setNote("")}>
            Couldn&apos;t do it
          </Button>
          <Button className="max-sm:flex-1" onClick={() => onHandBack(true, "")}>
            Done
          </Button>
        </div>
      ) : (
        <form
          className="flex w-full flex-wrap justify-end gap-2"
          onSubmit={(event) => {
            event.preventDefault()
            onHandBack(false, note.trim())
          }}
        >
          <Input
            autoFocus
            value={note}
            onChange={(event) => setNote(event.target.value)}
            aria-label="What went wrong?"
            placeholder="What went wrong? (optional)"
            className="basis-full"
          />
          <Button type="button" variant="outline" className="max-sm:flex-1" onClick={() => setNote(undefined)}>
            Cancel
          </Button>
          <Button type="submit" className="max-sm:flex-1">
            Send
          </Button>
        </form>
      )}
    </section>
  )
}
