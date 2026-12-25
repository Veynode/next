import { askByScan } from "@veynode/link"

import { account, GATEWAY_AT } from "./account"
import { browserName } from "./browser-name"
import { kept } from "./kept"

/** Signs this browser in by what it has scanned on a computer, once the person says yes there. `onWord`: what they compare. */
export async function joinByScan(key: string, onWord: (word: string) => void): Promise<void> {
  // Or the account it is in until now would not be left.
  await kept.load()
  const { word, code } = await askByScan({ gateway: GATEWAY_AT }, key, browserName(navigator))
  onWord(word)
  await account.join({ code: await code(), gateway: GATEWAY_AT })
}
