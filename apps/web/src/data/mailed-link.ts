import { type Asking, readAsking, readScanned } from "@veynode/link"
import { atom, getDefaultStore } from "jotai"

import { BASE, HOSTED, MOVED_TO } from "./hosted"

/**
 * What a link in a mail of the gateway was for. `reset`: its token lets the person choose a new password. `login` is of no
 * mail: `vn login` has opened it, and waits to be let in. Nor is `phone`: this one has scanned it on a computer, and `key` is that computer's.
 */
type MailedLink =
  | { is: "verified" | "expired" }
  | { is: "reset"; token: string }
  | { is: "login"; asking: Asking }
  | { is: "phone"; key: string }

/** The one that led here, until the person goes on. No page of the stack: it is there before anybody is signed in. */
export const mailedLink = atom<MailedLink>()

/** Takes it out of the address, where others could read the token. To be called before the stack reads that. */
export function takeLink(): void {
  if (!HOSTED) return
  const page = location.pathname.slice(BASE.length)
  if (page === "login") {
    const asking = readAsking(location.hash)
    getDefaultStore().set(mailedLink, asking ? { is: "login", asking } : { is: "expired" })
    history.replaceState(history.state, "", BASE)
  }
  if (page === "phone") {
    const key = readScanned(location.hash)
    getDefaultStore().set(mailedLink, key ? { is: "phone", key } : { is: "expired" })
    history.replaceState(history.state, "", BASE)
  }
  if (page !== "verified" && page !== "reset") return
  const asked = new URLSearchParams(location.search)
  const token = asked.get("token")
  const isGood = page === "verified" ? !asked.has("error") : token
  getDefaultStore().set(mailedLink, !isGood ? { is: "expired" } : token ? { is: "reset", token } : { is: "verified" })
  history.replaceState(history.state, "", BASE)
  // The mails lead to the address before, also for who signs up at the one there is now.
  if (MOVED_TO) location.replace(`${MOVED_TO}/${page}${asked.size > 0 ? `?${asked.toString()}` : ""}`)
}
