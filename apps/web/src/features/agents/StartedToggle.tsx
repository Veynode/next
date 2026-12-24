import type { SessionStatus } from "@veynode/protocol"
import { ChevronDownIcon } from "lucide-react"

import { StatusMark } from "./StatusMark"

/** Shows the chats that the agent of this one began. While they are hidden it says what they do. */
export function StartedToggle(props: { count: number; status: SessionStatus; isOpen: boolean; onPress: () => void }) {
  const { count, status, isOpen, onPress } = props
  const chats = `${count === 1 ? "the chat" : `the ${count} chats`} it started`
  return (
    <button
      type="button"
      data-part="started"
      aria-expanded={isOpen}
      aria-label={`${isOpen ? "Hide" : "Show"} ${chats}`}
      // A finger on it does not lift the row.
      onPointerDown={(press) => press.stopPropagation()}
      onClick={onPress}
    >
      {!isOpen && status !== "idle" ? <StatusMark status={status} /> : <span>{count}</span>}
      <ChevronDownIcon className="size-3.5" />
    </button>
  )
}
