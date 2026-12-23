/** An App in the conversation itself is no higher than this, in px. It scrolls what does not fit. */
export const MOST = 480
/** One that wants more than this is better seen beside the chat. */
const TOO_HIGH = 640
/** Its frame while it is out of sight and has not said how high it is. One that fills whatever it gets says just this. */
export const TRIAL = 120

/** How high an App is drawn in the conversation, by what it says of itself. Null: there it has only its card. */
export const heightInTalk = (said: number): number | null =>
  said <= TRIAL + 1 || said > TOO_HIGH ? null : Math.ceil(Math.min(said, MOST))
