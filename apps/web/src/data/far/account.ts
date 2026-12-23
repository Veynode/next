import { AccountClient } from "@veynode/link"
import { WEB_SERVICE } from "@veynode/protocol"

import { BASE } from "../hosted"
import { browserName } from "./browser-name"
import { kept } from "./kept"

/** Where the account service is, and its relay: where this page is from, which in development only passes it on. */
export const SERVICE_AT = location.origin + BASE.slice(0, -1)

export const account = new AccountClient({
  service: WEB_SERVICE,
  at: SERVICE_AT,
  kind: "browser",
  store: {
    get token() {
      return kept.now().token
    },
    set: kept.setToken,
  },
  identity: kept.identity,
  name: () => browserName(navigator),
})
