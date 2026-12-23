import { toast } from "@veynode/ui"

import { node } from "../data/node"
import { tell } from "./tell"

/** Removes a chat or a server: for a few seconds it can be brought back. */
export function takeAway(kind: "session" | "server", id: string, name: string, there = node): void {
  const { undo, done } = there.takeAway(kind, id)
  const [title, sticker] =
    kind === "session" ? (["Chat deleted", "cards"] as const) : (["Server removed", "server"] as const)
  toast.undo(title, undo, () => void done().catch(tell), { sticker, detail: name })
}
