import type { Failure, SessionState } from "@veynode/protocol"

import type { NoticeItem } from "./timeline"

/** Why a turn failed. By this it has its sticker. `unknown`: a node from before there were kinds says it. */
export type Trouble = Failure["kind"] | "refusal" | "length" | "unknown"

/** The words for each kind: the same thing is called the same everywhere, whatever an agent calls it. One line each. */
const TITLES: Record<Exclude<Failure["kind"], "other">, (agent: string) => string> = {
  limit: () => "Usage limit reached",
  busy: () => "Too many requests at once",
  service: () => "The model is unavailable",
  connection: () => "No connection to the model",
  sign_in: (agent) => `${agent} is not signed in`,
  full: () => "This chat has no room left",
  request: () => "Message not accepted",
  stopped: (agent) => `${agent} crashed`,
  restarted: () => "Veynode was restarted",
}

/** Nothing broke: it is there again later, or the person can do something about it. */
const WAITS = new Set<Failure["kind"]>(["limit", "busy", "sign_in", "full", "restarted"])

/** It comes to the same however often it is asked, or cannot be asked for again. */
const FINAL = new Set<Trouble | undefined>(["request", "full", "refusal", "length", "unknown", undefined])

/** What is said of a turn that failed. */
export function noticeOf(message: string, failure: Failure | undefined): Omit<NoticeItem, "id" | "seq" | "kind"> {
  if (!failure) return { tone: "error", about: "unknown", title: message }
  const { kind, agent, words, advice, canSignIn, resetsAt } = failure
  return {
    tone: WAITS.has(kind) ? "waiting" : "error",
    about: kind,
    title: kind !== "other" ? TITLES[kind](agent) : words ? `${agent} could not go on` : message,
    // A command in it.
    detail: kind === "full" ? "Start a new chat to go on" : advice?.replace(/`([^`]*)`/g, "“$1”"),
    words,
    canSignIn,
    resetsAt,
  }
}

export const canRetry = ({ about }: NoticeItem) => !FINAL.has(about)

/** Instead of the word of the turn, while the agent does not get through to its model. */
export const RETRYING: Record<NonNullable<SessionState["retrying"]>, string> = {
  connection: "Reconnecting…",
  service: "The model is busy, trying again…",
}
