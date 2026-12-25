import type { SessionState } from "@veynode/protocol"
import { Button } from "@veynode/ui"
import { type ReactNode, useMemo } from "react"

import { useChatRoom } from "../room/context"
import { AgentRow, NONE } from "./AgentRow"
import { whenOf } from "./rows"
import { saidIn } from "./timeline"

export type WaitingPromptsProps = {
  queue: SessionState["queue"]
  /** Those that are sent at a time. */
  later?: SessionState["later"]
  /** When the session goes on after its limit: until then none of them is sent. */
  goesOnAt?: SessionState["goesOnAt"]
  /** Takes all of the queue back into the composer. */
  onTakeBack?: (() => void) | undefined
  /** Sends them at once, and stops the turn for that. */
  onSendNow?: (() => void) | undefined
  /** Takes back one that is sent at a time. */
  onTakeLater?: ((id: string) => void) | undefined
}

/**
 * What the person wrote and the agent did not read yet, grey under the talk: while it works, as in Claude Code, and what
 * they want sent at a time. Once they have stopped it, it stays there until they send it.
 */
export function WaitingPrompts({
  queue,
  later = [],
  goesOnAt,
  onTakeBack,
  onSendNow,
  onTakeLater,
}: WaitingPromptsProps) {
  const stays = queue.some((prompt) => prompt.stays)
  return (
    <>
      {queue.length > 0 && (
        <Waiting prompts={queue} label={stays ? "Not sent yet" : "Not read by the agent yet"}>
          {stays && <span className="self-center px-2 text-xs text-muted-foreground">Not sent yet</span>}
          <Edit onEdit={onTakeBack}>
            Edit <kbd>↑</kbd>
          </Edit>
          <Button variant="ghost" size="xs" onMouseDown={(event) => event.preventDefault()} onClick={onSendNow}>
            Send now <kbd>Ctrl ↵</kbd>
          </Button>
        </Waiting>
      )}
      {later.map((prompt) => (
        <LaterPrompt key={prompt.id} prompt={prompt} goesOnAt={goesOnAt ?? 0} onEdit={() => onTakeLater?.(prompt.id)} />
      ))}
    </>
  )
}

function LaterPrompt({
  prompt,
  goesOnAt,
  onEdit,
}: {
  prompt: SessionState["queue"][number] & { at: number }
  goesOnAt: number
  onEdit: () => void
}) {
  const when = prompt.at < goesOnAt ? `when the limit resets, ${whenOf(goesOnAt)}` : whenOf(prompt.at)
  return (
    <Waiting prompts={useMemo(() => [prompt], [prompt])} label={`To be sent ${when}`}>
      <span className="self-center px-2 text-xs text-muted-foreground">To be sent {when}</span>
      <Edit onEdit={onEdit}>Edit</Edit>
    </Waiting>
  )
}

/** `children`: what is under them. */
function Waiting({ prompts, label, children }: { prompts: SessionState["queue"]; label: string; children: ReactNode }) {
  const items = useMemo(
    () => prompts.map(({ id, content }) => ({ id, seq: 0, at: 0, kind: "prompt" as const, ...saidIn(content) })),
    [prompts],
  )
  return (
    <div data-slot="waiting-prompts">
      <ul aria-label={label} className="flex flex-col gap-1">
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
      <div className="mt-1 flex justify-end">{children}</div>
    </div>
  )
}

function Edit({ onEdit, children }: { onEdit: (() => void) | undefined; children: ReactNode }) {
  const room = useChatRoom()
  return (
    <Button
      variant="ghost"
      size="xs"
      // Whoever is writing goes on.
      onMouseDown={(event) => event.preventDefault()}
      onClick={() => {
        // In the press itself, or a phone does not bring its keyboard.
        room?.editor.current?.focus()
        onEdit?.()
      }}
    >
      {children}
    </Button>
  )
}

const nobody = () => {}
