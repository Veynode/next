import { atom, getDefaultStore } from "jotai"

import { BASE, HOSTED } from "./hosted"

/** What a link in a mail of the gateway was for. `reset`: its token lets the person choose a new password. */
type MailedLink = { is: "verified" | "expired" } | { is: "reset"; token: string }

/** The one that led here, until the person goes on. No page of the stack: it is there before anybody is signed in. */
export const mailedLink = atom<MailedLink>()

/** Takes it out of the address, where others could read the token. To be called before the stack reads that. */
export function takeLink(): void {
  if (!HOSTED) return
  const page = location.pathname.slice(BASE.length)
  if (page !== "verified" && page !== "reset") return
  const asked = new URLSearchParams(location.search)
  const token = asked.get("token")
  const isGood = page === "verified" ? !asked.has("error") : token
  getDefaultStore().set(mailedLink, !isGood ? { is: "expired" } : token ? { is: "reset", token } : { is: "verified" })
  history.replaceState(history.state, "", BASE)
}
