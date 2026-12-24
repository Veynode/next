import { createContext, use } from "react"

import { TakeoverCard } from "../parts/TakeoverCard"
import type { TakeoverItem } from "./timeline"
import type { OnAnswer } from "./types"

/** What the page knows of the places where the person does by hand what an agent asks of them. */
export type Takeovers = {
  /** The name of the computer the session is on. */
  computer: string
  /** The person sits at it: its screen is in front of them, and there is nowhere to go. */
  isHere: boolean
  /** The request the person is at. */
  taken: string | undefined
  /** Goes there. How it went is said there, too. */
  onTake: (item: Pick<TakeoverItem, "id" | "takeover">) => void
}
export const TakeoversContext = createContext<Takeovers | null>(null)

/** Something only the person can do, by hand. */
export function TakeoverStep({ item, onAnswer }: { item: TakeoverItem; onAnswer: OnAnswer }) {
  const { computer = "This computer", isHere = false, taken, onTake } = use(TakeoversContext) ?? {}
  const { id, answer } = item
  const { terminal, web, ...said } = item.takeover
  return (
    <TakeoverCard
      name={id}
      postpones={false}
      away={terminal !== undefined || web !== undefined || !isHere}
      takeover={{
        ...said,
        place: terminal?.title ?? web?.site ?? computer,
        sticker: terminal ? "terminal" : web ? "globe" : "monitor",
        state: answer ?? (taken === id ? "active" : "waiting"),
      }}
      onAction={(action) => (action === "skip" ? onAnswer(id, { kind: "decline" }) : onTake?.(item))}
    />
  )
}
