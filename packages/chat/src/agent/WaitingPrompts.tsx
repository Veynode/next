import type { SessionState } from "@veynode/protocol"
import { Button } from "@veynode/ui"
import { useMemo } from "react"

import { useChatRoom } from "../room/context"
import { AgentRow, NONE } from "./AgentRow"
import { saidIn } from "./timeline"

export type WaitingPromptsProps = {
  queue: SessionState["queue"]
  /** Takes all of them back into the composer. */
  onTakeBack?: (() => void) | undefined
  /** Stops the turn, so that they are sent at once. */
  onSendNow?: (() => void) | undefined
}

/** What the person wrote while the agent works, grey under the talk until the agent reads it, as in Claude Code. */
export function WaitingPrompts({ queue, onTakeBack, onSendNow }: WaitingPromptsProps) {
  const room = useChatRoom()
  const items = useMemo(
    () => queue.map(({ id, content }) => ({ id, seq: 0, at: 0, kind: "prompt" as const, ...saidIn(content) })),
    [queue],
  )
  return (
    <div data-slot="waiting-prompts">
      <ul aria-label="Not read by the agent yet" className="flex flex-col gap-1">
        {items.map((item, i) => (
          // As in the talk: the corners where two bubbles meet.
          <li
            key={item.id}
            data-row={item.id}
            data-joins={[i > 0 && "above", i < items.length - 1 && "below"].filter(Boolean).join(" ")}
          >
            <AgentRow item={item} nested={NONE} live={false} running={false} cwd="" onAnswer={nobody} />
          </li>
        ))}
      </ul>
      <div className="mt-1 flex justify-end">
        <Button
          variant="ghost"
          size="xs"
          // Whoever is writing goes on.
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => {
            // In the press itself, or a phone does not bring its keyboard.
            room?.editor.current?.focus()
            onTakeBack?.()
          }}
        >
          Edit <kbd>↑</kbd>
        </Button>
        <Button variant="ghost" size="xs" onMouseDown={(event) => event.preventDefault()} onClick={onSendNow}>
          Send now <kbd>Ctrl ↵</kbd>
        </Button>
      </div>
    </div>
  )
}

const nobody = () => {}
