import type { TimelineItem } from "@veynode/chat/log"
import { addressOf } from "@veynode/protocol"

/** What the words in the field of a blank page mean to a browser. */
export type Written = {
  url: string
  /** `sure`: nothing but an address. `maybe`: a file can be called so, too. `search`: words to look for on the web. */
  is: "sure" | "maybe" | "search"
}

export function writtenAs(words: string): Written | undefined {
  const said = words.trim()
  if (said === "") return undefined
  const url = addressOf(said)
  // Of the others a tab is not opened from here.
  if (!/^https?:/.test(url)) return undefined
  if (/^(https?:\/\/|:?\d{2,5}(\/|$)|localhost([:/]|$))/i.test(said)) return { url, is: "sure" }
  // Every address without a protocol has its host at its beginning; what is looked for has none.
  const isSearch = url.startsWith("https://www.google.com/search?") && !/^(www\.)?google\.com/i.test(said)
  return { url, is: isSearch ? "search" : "maybe" }
}

const LOCAL = /\bhttps?:\/\/(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?(?:[/?#][^\s<>"'`()[\]{}|\\*]*)?/gi

/** The pages on the computer itself that the agent spoke of, such as those of a dev server, the last one first. */
export function localPages(items: readonly TimelineItem[]): string[] {
  const pages = new Set<string>()
  for (const item of items) {
    if (item.kind !== "text") continue
    for (const [found] of item.text.matchAll(LOCAL)) {
      // What ends the sentence is not of the address.
      const address = found.replace(/[.,;:!?。，；：！？、]+$/, "")
      if (!URL.canParse(address)) continue
      const { href } = new URL(address)
      pages.delete(href)
      pages.add(href)
    }
  }
  return [...pages].reverse()
}
