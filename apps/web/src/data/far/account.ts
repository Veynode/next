import { AccountClient } from "@veynode/link"

import { BASE } from "../hosted"
import { browserName } from "./browser-name"
import { kept } from "./kept"

/**
 * The gateway: where this page is from. The person's other devices call it by the same address, also in development,
 * where Vite passes on what is asked there.
 */
export const GATEWAY_AT = location.origin + BASE.slice(0, -1)

export const account = new AccountClient({
  kind: "browser",
  gateway: GATEWAY_AT,
  store: { now: () => kept.now().signedIn, set: kept.setSignedIn },
  name: () => browserName(navigator),
})
