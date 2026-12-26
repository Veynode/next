import type { StickerKind, ToolState } from "@veynode/ui"

/**
 * The chat's view model: what a transcript draws, and nothing about where it came from. An
 * adapter turns ACP events (or fixtures) into these; the components only read them.
 */

/** One line of what a Bot did, under its message ("Read 23 files in the Expenses folder"). */
export type ChatStep = { sticker: StickerKind; text: string }

/** What the Bot thought before it answered, folded into "Thought for 4s". */
export type ChatThought = { seconds: number; text: string }

/** A piece of work in progress or done, with its own state badge. */
export type ChatWork = { title: string; detail: string; state: ToolState; sticker: StickerKind }

/**
 * A file the agent changed: ACP's `diff` content (a tool call's path, the text before, or null
 * for a new file, and the text after, or null when it was deleted).
 */
export type ChatEdit = { path: string; oldText: string | null; newText: string | null }

/** A question the Bot needs the person to answer before it goes on. */
export type ChatApproval = {
  question: string
  /** The object that asks, when it is not the speaker (an app that wants to change something). */
  by?: StickerKind | undefined
  detail: string
  yes: string
  no: string
  /** A plain "allow this once", safe to answer away from the conversation. Without it, the person should read on first. */
  once?: boolean | undefined
  /** How long it has waited, said plainly ("waited 3 minutes"). */
  waited?: string | undefined
  /** What the Bot says back once answered. */
  onYes?: string | undefined
  onNo?: string | undefined
  /** The person's answer; undefined while it waits. */
  answer?: boolean | undefined
}

/**
 * waiting → active → checking → done, or failed (the agent asks again in a new message).
 * later: put off, still waiting. skipped: the agent goes on without it, or another way. declined: it is not to be done. running, ended: its command, however that went.
 */
export type TakeoverState =
  | "waiting"
  | "later"
  | "active"
  | "running"
  | "checking"
  | "done"
  | "ended"
  | "failed"
  | "skipped"
  | "declined"

/** Something only the person can do, by hand (a login, a code, a system prompt). */
export type ChatTakeover = {
  /** What is in the way ("The sign-in to the publishing console has expired"). */
  reason: string
  /** What the person should do, and when that is enough. */
  task: string
  until: string
  /** Where they do it ("Mac mini", "This computer"), and its sticker. */
  place: string
  sticker: StickerKind
  /** They only have to run this. */
  command?: string | undefined
  /** What the button says that leads there ("Sign in"), where that is not to open a page or the screen. */
  action?: string | undefined
  state: TakeoverState
  waited?: string | undefined
  /** What the person said when they gave it back. */
  note?: string | undefined
}

export type ChatMessage = {
  id: string
  from: "me" | "bot"
  /** May be empty when the message is only its parts (an app's approval). */
  text: string
  /** A time separator drawn above the message ("13:58"). */
  time?: string | undefined
  thought?: ChatThought | undefined
  steps?: ChatStep[] | undefined
  work?: ChatWork | undefined
  /** Files changed with this message, each shown as a diff. */
  edits?: ChatEdit[] | undefined
  approval?: ChatApproval | undefined
  takeover?: ChatTakeover | undefined
  /** The id of the MCP App shown with this message (Transcript's renderApp draws it). */
  app?: string | undefined
  /**
   * Set only on a message that has just arrived, so it animates once: "sent" rises out of the
   * composer, "received" grows out of the Bot's corner. What is there when the chat opens is
   * history, and never animates.
   */
  arrival?: "sent" | "received" | undefined
}

/** A step of a task, for TaskSteps (a Bot's current work). */
export type TaskStep = { id: string; title: string; done: boolean }
