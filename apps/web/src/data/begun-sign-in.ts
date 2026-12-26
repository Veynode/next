import { KEPT_AS } from "./hosted"

/** The person has so long for a page: see `SIGN_IN_MS` of the node. */
const KEPT_MS = 15 * 60_000

/** `isOver`: somebody is signed in, and the page still says so. */
type Begun = { attempt: string; way: string; at: number; isOver?: boolean }

const nameOf = (key: string) => `${KEPT_AS}begun-sign-in:${key}`

/**
 * The sign-in in a browser that this page has begun, until its dialog is closed. A phone may drop the page meanwhile: the
 * one that is loaded anew asks how it ended, and begins no other. `key`: of which agent on which computer.
 */
export const begunSignIn = {
  read(key: string, now = Date.now()): Begun | undefined {
    try {
      const begun = JSON.parse(sessionStorage.getItem(nameOf(key)) ?? "null") as Begun | null
      return begun && now - begun.at < KEPT_MS ? begun : undefined
    } catch {
      return undefined
    }
  },
  keep(key: string, begun: Begun | undefined): void {
    try {
      if (begun) sessionStorage.setItem(nameOf(key), JSON.stringify(begun))
      else sessionStorage.removeItem(nameOf(key))
    } catch {
      // Without it another one begins after the page was dropped.
    }
  },
}
