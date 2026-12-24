import { Button } from "@veynode/ui"
import type { ReactNode } from "react"

/** A button for the `action` of a `ChatRoom`, in the shape of the button to the end of the talk. */
export function ChatAction({ icon, children, onClick }: { icon: ReactNode; children: string; onClick: () => void }) {
  return (
    // Its own slot, or the rules for buttons would shape and move it.
    <Button data-slot="chat-action" variant="ghost" size="lg" onClick={onClick}>
      {icon}
      <span className="truncate">{children}</span>
    </Button>
  )
}
