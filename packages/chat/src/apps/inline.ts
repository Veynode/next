/** An App in the conversation itself is no higher than this, in px. It scrolls what does not fit. */
export const MOST = 480
/** One that wants more than this is better seen beside the chat. */
const TOO_HIGH = 640
/** Its frame while it is out of sight and has not said how high it is. One that fills whatever it gets says just this. */
export const TRIAL = 120

/** How high an App is drawn in the conversation, by what it says of itself. Null: there it has only its card. */
export const heightInTalk = (said: number): number | null =>
  said <= TRIAL + 1 || said > TOO_HIGH ? null : Math.ceil(Math.min(said, MOST))

/** One that is still small may be loading what it draws, from another server too. This long it may grow. */
const GROWS_MS = 10_000
/** What it asked its server for as it started is there after so long. Some leave a call open for as long as they run. */
const ANSWERED_MS = 3000

type Start = {
  /** So high it says it is. */
  said: number | undefined
  /** It is on the screen. Elsewhere a browser does not draw it, and it cannot say how high it is. */
  seen: boolean
  /** It has what its tool brought. */
  hasResult: boolean
  /** Some of its calls have no answer yet. */
  calls: boolean
  /** So long ago it had all it needs to draw: it was ready, seen, and had its result. */
  ms: number
}

/** The height an App gets as it starts, once that can be told. What it says later can only change it, not take it away. */
export function firstHeight({ said, seen, hasResult, calls, ms }: Start): number | null | "wait" {
  // What it waits for may make it higher, or be refused.
  if (calls && ms < ANSWERED_MS) return "wait"
  // Without a word it is not for the conversation.
  if (said === undefined) return seen ? null : "wait"
  if (said <= TRIAL + 1 && (!seen || !hasResult || ms < GROWS_MS)) return "wait"
  return heightInTalk(said)
}
