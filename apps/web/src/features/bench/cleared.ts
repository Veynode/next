import { atom } from "jotai"

import { savedAtom } from "../../shell/use-saved"

/** Far more than there are chats somebody still opens. */
const MOST = 200

/** By session, how far its log was when the person cleared what it was about. The one cleared last is at the end. */
type Cleared = [sessionId: string, seq: number][]

export const clearedAtom = savedAtom(
  "cleared-recent",
  (saved): Cleared =>
    (Array.isArray(saved) ? (saved as unknown[]) : []).flatMap((one) => {
      const [id, seq] = Array.isArray(one) ? (one as unknown[]) : []
      return typeof id === "string" && typeof seq === "number" ? [[id, seq]] : []
    }),
  true,
)

/** What the chat was about until now is not offered any more. What it comes to later is, also the same once more. */
export const clearRecentAtom = atom(null, (get, set, sessionId: string, seq: number) =>
  set(
    clearedAtom,
    [...get(clearedAtom).filter(([id]) => id !== sessionId), [sessionId, seq] satisfies Cleared[number]].slice(-MOST),
  ),
)
