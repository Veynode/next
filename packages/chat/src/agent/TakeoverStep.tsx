import { createContext, use } from "react"

import { AppIconContext } from "../apps/AppCard"
import { TakeoverCard } from "../parts/TakeoverCard"
import type { TakeoverItem } from "./timeline"
import type { OnAnswer } from "./types"

/** What the page knows of the places where the person does by hand what an agent asks of them. */
export type Takeovers = {
  /** The name of the computer the session is on. */
  computer: string
  /** The person sits at it: its screen is in front of them, and there is nowhere to go. */
  isHere: boolean
  /** Its Veynode tells the agent when the person refuses. An older one would say that they skip it. */
  refuses: boolean
  /** The request the person is at. */
  taken: string | undefined
  /** The request whose command they have started, on whichever device. */
  running: string | undefined
  /** Starts its command, and goes there. */
  onRun: (item: TakeoverItem) => void
  /** Goes there. How it went is said there, too. */
  onTake: (item: Pick<TakeoverItem, "id" | "takeover">) => void
}
export const TakeoversContext = createContext<Takeovers | null>(null)

/** Something only the person can do, by hand: before them, or on another computer, which is named then. */
export function TakeoverStep({ item, onAnswer }: { item: TakeoverItem; onAnswer: OnAnswer }) {
  const {
    computer = "The computer",
    isHere = false,
    refuses = false,
    taken,
    running,
    onTake,
    onRun,
  } = use(TakeoversContext) ?? {}
  const drawApp = use(AppIconContext)
  const { id, answer } = item
  const { terminal, web, server, ...said } = item.takeover
  const tab = terminal?.title ?? web?.site
  const away = tab !== undefined || !isHere
  return (
    <TakeoverCard
      name={id}
      icon={server === undefined ? undefined : drawApp(server, 40)}
      postpones={false}
      refuses={refuses}
      away={away}
      takeover={{
        ...said,
        place: [tab, isHere ? "This computer" : computer].filter(Boolean).join(" · "),
        command: terminal?.command,
        action: server === undefined ? undefined : "Sign in",
        sticker: server !== undefined ? "cloud" : terminal ? "terminal" : web ? "globe" : isHere ? "laptop" : "monitor",
        state: answer ?? (running === id ? "running" : taken === id && away ? "active" : "waiting"),
      }}
      onAction={(action) => {
        if (action === "skip") onAnswer(id, { kind: "decline" })
        else if (action === "decline") onAnswer(id, { kind: "decline", refused: true })
        else if (action === "done") onAnswer(id, { kind: "handed_back", done: true })
        else if (action === "run") onRun?.(item)
        else onTake?.(item)
      }}
    />
  )
}
