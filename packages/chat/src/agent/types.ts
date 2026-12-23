import type { Answer } from "@veynode/protocol"

/** The person answered what the agent asked. */
export type OnAnswer = (requestId: string, answer: Answer) => void
