import { ChevronDownIcon } from "lucide-react"

import type { Mark } from "./folders"
import { markWords, StatusMark } from "./StatusMark"

/** Shows the chats that the agent of this one began. While they are hidden it says what they do. */
export function StartedToggle(props: { count: number; mark: Mark | undefined; isOpen: boolean; onPress: () => void }) {
  const { count, isOpen, onPress } = props
  const mark = props.isOpen ? undefined : props.mark
  const chats = `${count === 1 ? "the chat" : `the ${count} chats`} it started`
  return (
    <button
      type="button"
      data-part="started"
      aria-expanded={isOpen}
      aria-label={`${isOpen ? "Hide" : "Show"} ${chats}${mark ? `: ${markWords[mark]}` : ""}`}
      // A finger on it does not lift the row.
      onPointerDown={(press) => press.stopPropagation()}
      onClick={onPress}
    >
      {mark ? <StatusMark mark={mark} /> : <span>{count}</span>}
      <ChevronDownIcon className="size-3.5" />
    </button>
  )
}
