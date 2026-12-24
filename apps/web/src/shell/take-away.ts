import { toast } from "@veynode/ui"

import { type Leaving, node } from "../data/node"
import { tell } from "./tell"

const SAID = {
  session: ["Chat deleted", "cards"],
  server: ["Server removed", "server"],
  agent: ["Agent removed", "terminal"],
} as const

/** Removes a chat, a server or an agent: for a few seconds it can be brought back. */
export function takeAway(kind: Leaving, id: string, name: string, there = node): void {
  const { undo, done } = there.takeAway(kind, id)
  const [title, sticker] = SAID[kind]
  toast.undo(title, undo, () => void done().catch(tell), { sticker, detail: name })
}
